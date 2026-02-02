/**
 * MCP Transport Layer
 *
 * Implements transport mechanisms for MCP communication:
 * - stdio: For local subprocess communication
 * - HTTP/SSE: For remote server communication
 */

import type { Subprocess } from "bun";
import type { JsonRpcMessage, JsonRpcResponse, RequestId } from "./types.js";

// ============================================================================
// Transport Interface
// ============================================================================

/** Transport state */
export type TransportState = "disconnected" | "connecting" | "connected" | "error";

/** Transport event handlers */
export interface TransportEvents {
  onMessage?: (message: JsonRpcMessage) => void;
  onError?: (error: Error) => void;
  onClose?: () => void;
  onStateChange?: (state: TransportState) => void;
}

/** Base transport interface */
export interface MCPTransport {
  /** Current transport state */
  readonly state: TransportState;

  /** Connect to the transport */
  connect(): Promise<void>;

  /** Disconnect from the transport */
  disconnect(): Promise<void>;

  /** Send a message */
  send(message: JsonRpcMessage): Promise<void>;

  /** Set event handlers */
  setHandlers(handlers: TransportEvents): void;
}

// ============================================================================
// Stdio Transport
// ============================================================================

/** Stdio transport configuration */
export interface StdioTransportConfig {
  /** Command to execute */
  command: string;
  /** Command arguments */
  args?: string[];
  /** Environment variables */
  env?: Record<string, string>;
  /** Working directory */
  cwd?: string;
}

/**
 * Create a stdio transport for communicating with a local MCP server process
 */
export function createStdioTransport(config: StdioTransportConfig): MCPTransport {
  let state: TransportState = "disconnected";
  let handlers: TransportEvents = {};
  let childProcess: Subprocess<"pipe", "pipe", "pipe"> | null = null;
  let buffer = "";
  let readLoopRunning = false;

  const setState = (newState: TransportState) => {
    state = newState;
    handlers.onStateChange?.(newState);
  };

  const parseMessages = (data: string): JsonRpcMessage[] => {
    buffer += data;
    const messages: JsonRpcMessage[] = [];

    // MCP uses newline-delimited JSON
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? ""; // Keep incomplete line in buffer

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) continue;

      try {
        const parsed = JSON.parse(trimmed) as JsonRpcMessage;
        messages.push(parsed);
      } catch {
        // Skip malformed JSON lines
        handlers.onError?.(new Error(`Failed to parse JSON-RPC message: ${trimmed.slice(0, 100)}`));
      }
    }

    return messages;
  };

  const startReadLoop = async () => {
    if (!childProcess || readLoopRunning) return;
    readLoopRunning = true;

    const reader = childProcess.stdout.getReader();
    const decoder = new TextDecoder();

    try {
      while (readLoopRunning && childProcess) {
        const { done, value } = await reader.read();
        if (done) break;

        const text = decoder.decode(value, { stream: true });
        const messages = parseMessages(text);

        for (const message of messages) {
          handlers.onMessage?.(message);
        }
      }
    } catch (error) {
      if (readLoopRunning) {
        handlers.onError?.(error instanceof Error ? error : new Error(String(error)));
      }
    } finally {
      readLoopRunning = false;
      reader.releaseLock();
    }
  };

  const startErrorLoop = async () => {
    if (!childProcess) return;

    const reader = childProcess.stderr.getReader();
    const decoder = new TextDecoder();

    try {
      while (childProcess) {
        const { done, value } = await reader.read();
        if (done) break;

        const text = decoder.decode(value, { stream: true });
        if (text.trim()) {
          handlers.onError?.(new Error(`MCP server stderr: ${text.trim()}`));
        }
      }
    } catch {
      // Ignore stderr read errors
    } finally {
      reader.releaseLock();
    }
  };

  return {
    get state() {
      return state;
    },

    async connect(): Promise<void> {
      if (state === "connected" || state === "connecting") {
        return;
      }

      setState("connecting");

      try {
        // Build spawn options
        const spawnEnv = config.env ? { ...Bun.env, ...config.env } : Bun.env;

        // Spawn the MCP server process
        const spawnArgs: string[] = config.args ?? [];
        childProcess = Bun.spawn([config.command, ...spawnArgs], {
          stdin: "pipe",
          stdout: "pipe",
          stderr: "pipe",
          env: spawnEnv,
          cwd: config.cwd ?? process.cwd(),
        });

        // Start reading stdout and stderr
        startReadLoop();
        startErrorLoop();

        // Monitor process exit
        childProcess.exited.then((exitCode) => {
          if (state === "connected") {
            handlers.onError?.(new Error(`MCP server process exited with code ${exitCode}`));
            setState("disconnected");
            handlers.onClose?.();
          }
        });

        setState("connected");
      } catch (error) {
        setState("error");
        throw error;
      }
    },

    async disconnect(): Promise<void> {
      if (state === "disconnected") {
        return;
      }

      readLoopRunning = false;

      if (childProcess) {
        try {
          childProcess.kill();
          await childProcess.exited;
        } catch {
          // Ignore kill errors
        }
        childProcess = null;
      }

      buffer = "";
      setState("disconnected");
      handlers.onClose?.();
    },

    async send(message: JsonRpcMessage): Promise<void> {
      if (state !== "connected" || !childProcess) {
        throw new Error("Transport not connected");
      }

      const data = `${JSON.stringify(message)}\n`;
      childProcess.stdin.write(data);
      await childProcess.stdin.flush();
    },

    setHandlers(newHandlers: TransportEvents): void {
      handlers = newHandlers;
    },
  };
}

// ============================================================================
// HTTP/SSE Transport
// ============================================================================

/** HTTP transport configuration */
export interface HttpTransportConfig {
  /** Base URL of the MCP server */
  baseUrl: string;
  /** Optional headers to include in requests */
  headers?: Record<string, string>;
  /** Request timeout in milliseconds */
  timeout?: number;
}

/**
 * Create an HTTP/SSE transport for communicating with a remote MCP server
 *
 * This transport uses:
 * - POST requests for sending messages
 * - Server-Sent Events (SSE) for receiving notifications
 */
export function createHttpTransport(config: HttpTransportConfig): MCPTransport {
  let state: TransportState = "disconnected";
  let handlers: TransportEvents = {};
  let eventSource: EventSource | null = null;
  let abortController: AbortController | null = null;

  const baseUrl = config.baseUrl.replace(/\/$/, "");
  const timeout = config.timeout ?? 30000;

  const setState = (newState: TransportState) => {
    state = newState;
    handlers.onStateChange?.(newState);
  };

  const getHeaders = (): Record<string, string> => {
    return {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      ...config.headers,
    };
  };

  return {
    get state() {
      return state;
    },

    async connect(): Promise<void> {
      if (state === "connected" || state === "connecting") {
        return;
      }

      setState("connecting");

      try {
        // Test connection with a simple request
        abortController = new AbortController();
        const testResponse = await fetch(baseUrl, {
          method: "GET",
          headers: getHeaders(),
          signal: abortController.signal,
        });

        if (!testResponse.ok) {
          throw new Error(`Failed to connect: HTTP ${testResponse.status}`);
        }

        // Set up SSE for server notifications if supported
        // Note: SSE support is optional and primarily for browser environments
        // In Node.js/Bun, we rely on request/response pattern instead
        // Skipping SSE setup in non-browser environments

        setState("connected");
      } catch (error) {
        setState("error");
        throw error;
      }
    },

    async disconnect(): Promise<void> {
      if (state === "disconnected") {
        return;
      }

      if (eventSource) {
        eventSource.close();
        eventSource = null;
      }

      if (abortController) {
        abortController.abort();
        abortController = null;
      }

      setState("disconnected");
      handlers.onClose?.();
    },

    async send(message: JsonRpcMessage): Promise<void> {
      if (state !== "connected") {
        throw new Error("Transport not connected");
      }

      abortController = new AbortController();
      const timeoutId = setTimeout(() => abortController?.abort(), timeout);

      try {
        const response = await fetch(baseUrl, {
          method: "POST",
          headers: getHeaders(),
          body: JSON.stringify(message),
          signal: abortController.signal,
        });

        clearTimeout(timeoutId);

        if (!response.ok) {
          throw new Error(`HTTP error: ${response.status}`);
        }

        // If this is a request (has id), we expect a response
        if ("id" in message) {
          const responseData = (await response.json()) as JsonRpcResponse;
          handlers.onMessage?.(responseData);
        }
      } catch (error) {
        clearTimeout(timeoutId);
        throw error;
      }
    },

    setHandlers(newHandlers: TransportEvents): void {
      handlers = newHandlers;
    },
  };
}

// ============================================================================
// Transport Utilities
// ============================================================================

/** Pending request tracking */
export interface PendingRequest<T = unknown> {
  resolve: (result: T) => void;
  reject: (error: Error) => void;
  timeout: ReturnType<typeof setTimeout>;
}

/**
 * Create a request/response manager for tracking pending requests
 */
export function createRequestManager(timeoutMs = 30000) {
  const pending = new Map<RequestId, PendingRequest>();

  return {
    /** Track a new request */
    track<T>(id: RequestId): Promise<T> {
      return new Promise((resolve, reject) => {
        const timeoutHandle = setTimeout(() => {
          pending.delete(id);
          reject(new Error(`Request timeout: ${id}`));
        }, timeoutMs);

        pending.set(id, {
          resolve: resolve as (result: unknown) => void,
          reject,
          timeout: timeoutHandle,
        });
      });
    },

    /** Resolve a pending request */
    resolve(id: RequestId, result: unknown): boolean {
      const request = pending.get(id);
      if (!request) return false;

      clearTimeout(request.timeout);
      pending.delete(id);
      request.resolve(result);
      return true;
    },

    /** Reject a pending request */
    reject(id: RequestId, error: Error): boolean {
      const request = pending.get(id);
      if (!request) return false;

      clearTimeout(request.timeout);
      pending.delete(id);
      request.reject(error);
      return true;
    },

    /** Check if a request is pending */
    has(id: RequestId): boolean {
      return pending.has(id);
    },

    /** Get the number of pending requests */
    size(): number {
      return pending.size;
    },

    /** Cancel all pending requests */
    cancelAll(reason: string): void {
      for (const [, request] of pending) {
        clearTimeout(request.timeout);
        request.reject(new Error(reason));
      }
      pending.clear();
    },
  };
}

/**
 * Check if running in a browser environment
 */
export function isBrowser(): boolean {
  // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition
  return typeof globalThis !== "undefined" && "window" in globalThis && "document" in globalThis;
}

/**
 * Determine the best transport type based on environment
 */
export function recommendTransport(serverUrl: string): "stdio" | "http" {
  // If it looks like a URL, use HTTP
  if (serverUrl.startsWith("http://") || serverUrl.startsWith("https://")) {
    return "http";
  }

  // If in browser, must use HTTP
  if (isBrowser()) {
    return "http";
  }

  // Otherwise, assume it's a command for stdio
  return "stdio";
}
