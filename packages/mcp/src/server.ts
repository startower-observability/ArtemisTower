/**
 * MCP Server
 *
 * Implements an MCP server that exposes Artemis tools to external clients.
 * Supports both stdio and HTTP transports.
 */

import type {
  CallToolParams,
  CallToolResult,
  GetPromptParams,
  GetPromptResult,
  Implementation,
  InitializeParams,
  InitializeResult,
  JsonRpcMessage,
  JsonRpcNotification,
  JsonRpcRequest,
  ListPromptsResult,
  ListResourcesResult,
  ListToolsResult,
  MCPPrompt,
  MCPResource,
  MCPTool,
  PromptMessage,
  ReadResourceParams,
  ReadResourceResult,
  ResourceContents,
  ServerCapabilities,
  TextContent,
  ToolInputSchema,
} from "./types.js";
import {
  ErrorCode,
  MCPMethod,
  MCP_PROTOCOL_VERSION,
  createErrorResponse,
  createNotification,
  createSuccessResponse,
  isNotification,
  isRequest,
} from "./types.js";

// ============================================================================
// Server Types
// ============================================================================

/** Tool handler function */
export type ServerToolHandler = (
  args: Record<string, unknown>
) => Promise<{ content: string; isError?: boolean }>;

/** Resource handler function */
export type ServerResourceHandler = (
  uri: string
) => Promise<{ text?: string; blob?: string; mimeType?: string }>;

/** Prompt handler function */
export type ServerPromptHandler = (args: Record<string, string>) => Promise<{
  description?: string;
  messages: Array<{ role: "user" | "assistant"; content: string }>;
}>;

/** Server tool definition */
export interface ServerTool {
  name: string;
  description: string;
  inputSchema: ToolInputSchema;
  handler: ServerToolHandler;
}

/** Server resource definition */
export interface ServerResource {
  uri: string;
  name: string;
  description?: string;
  mimeType?: string;
  handler: ServerResourceHandler;
}

/** Server prompt definition */
export interface ServerPrompt {
  name: string;
  description?: string;
  arguments?: Array<{ name: string; description?: string; required?: boolean }>;
  handler: ServerPromptHandler;
}

/** MCP Server configuration */
export interface MCPServerConfig {
  /** Server name */
  name: string;
  /** Server version */
  version: string;
  /** Server capabilities */
  capabilities?: ServerCapabilities;
  /** Instructions for the client (optional) */
  instructions?: string;
}

/** MCP Server events */
export interface MCPServerEvents {
  onClientConnected?: (clientInfo: Implementation) => void;
  onClientDisconnected?: () => void;
  onError?: (error: Error) => void;
  onToolCall?: (name: string, args: Record<string, unknown>) => void;
}

/** MCP Server interface */
export interface MCPServer {
  /** Server configuration */
  readonly config: MCPServerConfig;
  /** Whether the server is initialized */
  readonly initialized: boolean;
  /** Connected client info */
  readonly clientInfo: Implementation | null;

  /** Register a tool */
  registerTool(tool: ServerTool): void;

  /** Unregister a tool */
  unregisterTool(name: string): boolean;

  /** Register a resource */
  registerResource(resource: ServerResource): void;

  /** Unregister a resource */
  unregisterResource(uri: string): boolean;

  /** Register a prompt */
  registerPrompt(prompt: ServerPrompt): void;

  /** Unregister a prompt */
  unregisterPrompt(name: string): boolean;

  /** Handle an incoming message */
  handleMessage(message: JsonRpcMessage): Promise<JsonRpcMessage | null>;

  /** Set event handlers */
  setHandlers(handlers: MCPServerEvents): void;

  /** Notify clients that tools have changed */
  notifyToolsChanged(): JsonRpcNotification;

  /** Notify clients that resources have changed */
  notifyResourcesChanged(): JsonRpcNotification;

  /** Notify clients that prompts have changed */
  notifyPromptsChanged(): JsonRpcNotification;
}

// ============================================================================
// Server Implementation
// ============================================================================

/**
 * Create a new MCP server
 */
export function createMCPServer(config: MCPServerConfig): MCPServer {
  let initialized = false;
  let clientInfo: Implementation | null = null;
  let handlers: MCPServerEvents = {};

  const tools = new Map<string, ServerTool>();
  const resources = new Map<string, ServerResource>();
  const prompts = new Map<string, ServerPrompt>();

  const serverCapabilities: ServerCapabilities = config.capabilities ?? {
    tools: { listChanged: true },
    resources: { listChanged: true, subscribe: false },
    prompts: { listChanged: true },
  };

  // Method handlers
  const handleInitialize = async (params: InitializeParams): Promise<InitializeResult> => {
    clientInfo = params.clientInfo;
    // params.capabilities stored for future use
    initialized = true;

    handlers.onClientConnected?.(params.clientInfo);

    const result: InitializeResult = {
      protocolVersion: MCP_PROTOCOL_VERSION,
      serverInfo: {
        name: config.name,
        version: config.version,
      },
      capabilities: serverCapabilities,
    };

    if (config.instructions !== undefined) {
      result.instructions = config.instructions;
    }

    return result;
  };

  const handleListTools = async (): Promise<ListToolsResult> => {
    const toolList: MCPTool[] = [];
    for (const t of tools.values()) {
      const tool: MCPTool = {
        name: t.name,
        inputSchema: t.inputSchema,
      };
      if (t.description) {
        tool.description = t.description;
      }
      toolList.push(tool);
    }
    return { tools: toolList };
  };

  const handleCallTool = async (params: CallToolParams): Promise<CallToolResult> => {
    const tool = tools.get(params.name);
    if (!tool) {
      return {
        content: [{ type: "text", text: `Tool "${params.name}" not found` }],
        isError: true,
      };
    }

    handlers.onToolCall?.(params.name, params.arguments ?? {});

    try {
      const result = await tool.handler(params.arguments ?? {});
      const content: TextContent = { type: "text", text: result.content };
      const callResult: CallToolResult = { content: [content] };
      if (result.isError === true) {
        callResult.isError = true;
      }
      return callResult;
    } catch (error) {
      return {
        content: [{ type: "text", text: error instanceof Error ? error.message : String(error) }],
        isError: true,
      };
    }
  };

  const handleListResources = async (): Promise<ListResourcesResult> => {
    const resourceList: MCPResource[] = [];
    for (const r of resources.values()) {
      const resource: MCPResource = {
        uri: r.uri,
        name: r.name,
      };
      if (r.description !== undefined) {
        resource.description = r.description;
      }
      if (r.mimeType !== undefined) {
        resource.mimeType = r.mimeType;
      }
      resourceList.push(resource);
    }
    return { resources: resourceList };
  };

  const handleReadResource = async (params: ReadResourceParams): Promise<ReadResourceResult> => {
    const resource = resources.get(params.uri);
    if (!resource) {
      throw new Error(`Resource "${params.uri}" not found`);
    }

    const result = await resource.handler(params.uri);
    const contents: ResourceContents = { uri: params.uri };
    if (result.mimeType !== undefined) {
      contents.mimeType = result.mimeType;
    }
    if (result.text !== undefined) {
      contents.text = result.text;
    }
    if (result.blob !== undefined) {
      contents.blob = result.blob;
    }
    return { contents: [contents] };
  };

  const handleListPrompts = async (): Promise<ListPromptsResult> => {
    const promptList: MCPPrompt[] = [];
    for (const p of prompts.values()) {
      const prompt: MCPPrompt = { name: p.name };
      if (p.description !== undefined) {
        prompt.description = p.description;
      }
      if (p.arguments !== undefined) {
        prompt.arguments = p.arguments;
      }
      promptList.push(prompt);
    }
    return { prompts: promptList };
  };

  const handleGetPrompt = async (params: GetPromptParams): Promise<GetPromptResult> => {
    const prompt = prompts.get(params.name);
    if (!prompt) {
      throw new Error(`Prompt "${params.name}" not found`);
    }

    const result = await prompt.handler(params.arguments ?? {});
    const messages: PromptMessage[] = result.messages.map((m) => ({
      role: m.role,
      content: { type: "text" as const, text: m.content },
    }));

    const promptResult: GetPromptResult = { messages };
    if (result.description !== undefined) {
      promptResult.description = result.description;
    }
    return promptResult;
  };

  const handlePing = async (): Promise<Record<string, never>> => {
    return {};
  };

  return {
    get config() {
      return config;
    },

    get initialized() {
      return initialized;
    },

    get clientInfo() {
      return clientInfo;
    },

    registerTool(tool: ServerTool): void {
      tools.set(tool.name, tool);
    },

    unregisterTool(name: string): boolean {
      return tools.delete(name);
    },

    registerResource(resource: ServerResource): void {
      resources.set(resource.uri, resource);
    },

    unregisterResource(uri: string): boolean {
      return resources.delete(uri);
    },

    registerPrompt(prompt: ServerPrompt): void {
      prompts.set(prompt.name, prompt);
    },

    unregisterPrompt(name: string): boolean {
      return prompts.delete(name);
    },

    async handleMessage(message: JsonRpcMessage): Promise<JsonRpcMessage | null> {
      // Handle notifications (no response expected)
      if (isNotification(message)) {
        const notification = message as JsonRpcNotification;
        if (notification.method === MCPMethod.Initialized) {
          // Client acknowledged initialization
          return null;
        }
        if (notification.method === MCPMethod.CancelRequest) {
          // Handle cancellation (not implemented yet)
          return null;
        }
        return null;
      }

      // Handle requests
      if (!isRequest(message)) {
        return createErrorResponse(null, ErrorCode.InvalidRequest, "Invalid message format");
      }

      const request = message as JsonRpcRequest;
      const { id, method, params } = request;

      try {
        let result: unknown;

        switch (method) {
          case MCPMethod.Initialize:
            result = await handleInitialize(params as InitializeParams);
            break;

          case MCPMethod.Ping:
            result = await handlePing();
            break;

          case MCPMethod.ListTools:
            if (!initialized) {
              return createErrorResponse(
                id,
                ErrorCode.ServerNotInitialized,
                "Server not initialized"
              );
            }
            result = await handleListTools();
            break;

          case MCPMethod.CallTool:
            if (!initialized) {
              return createErrorResponse(
                id,
                ErrorCode.ServerNotInitialized,
                "Server not initialized"
              );
            }
            result = await handleCallTool(params as CallToolParams);
            break;

          case MCPMethod.ListResources:
            if (!initialized) {
              return createErrorResponse(
                id,
                ErrorCode.ServerNotInitialized,
                "Server not initialized"
              );
            }
            result = await handleListResources();
            break;

          case MCPMethod.ReadResource:
            if (!initialized) {
              return createErrorResponse(
                id,
                ErrorCode.ServerNotInitialized,
                "Server not initialized"
              );
            }
            result = await handleReadResource(params as ReadResourceParams);
            break;

          case MCPMethod.ListPrompts:
            if (!initialized) {
              return createErrorResponse(
                id,
                ErrorCode.ServerNotInitialized,
                "Server not initialized"
              );
            }
            result = await handleListPrompts();
            break;

          case MCPMethod.GetPrompt:
            if (!initialized) {
              return createErrorResponse(
                id,
                ErrorCode.ServerNotInitialized,
                "Server not initialized"
              );
            }
            result = await handleGetPrompt(params as GetPromptParams);
            break;

          default:
            return createErrorResponse(id, ErrorCode.MethodNotFound, `Method not found: ${method}`);
        }

        return createSuccessResponse(id, result);
      } catch (error) {
        const errorMessage = error instanceof Error ? error.message : String(error);
        handlers.onError?.(error instanceof Error ? error : new Error(errorMessage));
        return createErrorResponse(id, ErrorCode.InternalError, errorMessage);
      }
    },

    setHandlers(newHandlers: MCPServerEvents): void {
      handlers = newHandlers;
    },

    notifyToolsChanged(): JsonRpcNotification {
      return createNotification(MCPMethod.ToolsListChanged);
    },

    notifyResourcesChanged(): JsonRpcNotification {
      return createNotification(MCPMethod.ResourceListChanged);
    },

    notifyPromptsChanged(): JsonRpcNotification {
      return createNotification(MCPMethod.PromptsListChanged);
    },
  };
}

// ============================================================================
// Stdio Server Runner
// ============================================================================

/**
 * Run an MCP server over stdio
 * This is the standard way to run an MCP server for tools like Claude Desktop
 */
export async function runStdioServer(server: MCPServer): Promise<void> {
  const decoder = new TextDecoder();
  const encoder = new TextEncoder();
  let buffer = "";

  const stdout = Bun.stdout.writer();

  const sendMessage = async (message: JsonRpcMessage) => {
    const data = `${JSON.stringify(message)}\n`;
    stdout.write(encoder.encode(data));
    await stdout.flush();
  };

  // Read from stdin
  const stdin = Bun.stdin.stream();
  const reader = stdin.getReader();

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });

      // Process complete lines
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) continue;

        try {
          const message = JSON.parse(trimmed) as JsonRpcMessage;
          const response = await server.handleMessage(message);
          if (response) {
            await sendMessage(response);
          }
        } catch (error) {
          const errorResponse = createErrorResponse(
            null,
            ErrorCode.ParseError,
            error instanceof Error ? error.message : "Parse error"
          );
          await sendMessage(errorResponse);
        }
      }
    }
  } finally {
    reader.releaseLock();
  }
}

// ============================================================================
// HTTP Server Runner
// ============================================================================

/** HTTP server options */
export interface HttpServerOptions {
  /** Port to listen on */
  port?: number;
  /** Host to bind to */
  host?: string;
}

/** HTTP server result */
export interface HttpServerResult {
  stop: () => void;
  port: number;
}

/**
 * Run an MCP server over HTTP
 */
export function runHttpServer(
  server: MCPServer,
  options: HttpServerOptions = {}
): HttpServerResult {
  const port = options.port ?? 3100;
  const host = options.host ?? "localhost";

  const httpServer = Bun.serve({
    port,
    hostname: host,

    async fetch(req) {
      const url = new URL(req.url);

      // Health check
      if (url.pathname === "/health" && req.method === "GET") {
        return new Response(JSON.stringify({ status: "ok", initialized: server.initialized }), {
          headers: { "Content-Type": "application/json" },
        });
      }

      // MCP endpoint
      if (url.pathname === "/" && req.method === "POST") {
        try {
          const body = await req.json();
          const response = await server.handleMessage(body as JsonRpcMessage);

          if (response) {
            return new Response(JSON.stringify(response), {
              headers: { "Content-Type": "application/json" },
            });
          }

          return new Response(null, { status: 204 });
        } catch (error) {
          const errorResponse = createErrorResponse(
            null,
            ErrorCode.ParseError,
            error instanceof Error ? error.message : "Parse error"
          );
          return new Response(JSON.stringify(errorResponse), {
            status: 400,
            headers: { "Content-Type": "application/json" },
          });
        }
      }

      // Server info
      if (url.pathname === "/" && req.method === "GET") {
        return new Response(
          JSON.stringify({
            name: server.config.name,
            version: server.config.version,
            protocol: MCP_PROTOCOL_VERSION,
          }),
          { headers: { "Content-Type": "application/json" } }
        );
      }

      return new Response("Not Found", { status: 404 });
    },
  });

  return {
    stop: () => httpServer.stop(),
    port: httpServer.port as number,
  };
}

// ============================================================================
// Helper: Register Artemis Tools
// ============================================================================

/** Tool definition compatible with Artemis ToolRegistry */
export interface ArtemisToolDefinition {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

/** Tool handler compatible with Artemis */
export type ArtemisToolHandler = (args: Record<string, unknown>) => Promise<{
  success: boolean;
  output?: unknown;
  error?: string;
}>;

/**
 * Register Artemis tools with an MCP server
 */
export function registerArtemisTools(
  server: MCPServer,
  tools: Array<{ definition: ArtemisToolDefinition; handler: ArtemisToolHandler }>
): void {
  for (const { definition, handler } of tools) {
    server.registerTool({
      name: definition.name,
      description: definition.description,
      inputSchema: definition.parameters as unknown as ToolInputSchema,
      handler: async (args) => {
        const result = await handler(args);
        if (result.success) {
          return {
            content:
              typeof result.output === "string" ? result.output : JSON.stringify(result.output),
            isError: false,
          };
        }
        return {
          content: result.error ?? "Tool execution failed",
          isError: true,
        };
      },
    });
  }
}
