/**
 * Bus client - connects to the server and sends/receives messages
 */

import type { Socket } from "bun";
import {
  type BusMessage,
  type BusMessageType,
  type MessageHandler,
  type PendingRequest,
  createMessage,
  deserializeMessage,
  serializeMessage,
} from "./types.js";

export interface BusClient {
  connect(): Promise<void>;
  disconnect(): Promise<void>;
  send(type: BusMessageType, payload: unknown, target?: string): Promise<void>;
  request(
    type: BusMessageType,
    payload: unknown,
    target?: string,
    timeoutMs?: number
  ): Promise<BusMessage>;
  onMessage(handler: MessageHandler): () => void;
  isConnected(): boolean;
}

export interface BusClientOptions {
  socketPath: string;
  clientId: string;
  reconnect?: boolean;
  reconnectDelayMs?: number;
}

const DEFAULT_TIMEOUT = 30000;

export function createClient(options: BusClientOptions): BusClient {
  const { socketPath, clientId, reconnect = true, reconnectDelayMs = 1000 } = options;

  let socket: Socket<undefined> | null = null;
  let buffer = "";
  let connected = false;
  let reconnectTimer: Timer | null = null;

  const handlers: MessageHandler[] = [];
  const pendingRequests = new Map<string, PendingRequest>();

  function handleMessage(message: BusMessage): void {
    // Check if this is a response to a pending request
    if (message.replyTo) {
      const pending = pendingRequests.get(message.replyTo);
      if (pending) {
        pendingRequests.delete(message.replyTo);
        clearTimeout(pending.timeout);
        pending.resolve(message);
        return;
      }
    }

    // Otherwise, dispatch to handlers
    for (const handler of handlers) {
      handler(message).catch((err) => {
        console.error("[bus:client] Handler error:", err);
      });
    }
  }

  function processData(data: string): void {
    buffer += data;

    // Process complete messages (newline-delimited)
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";

    for (const line of lines) {
      if (!line.trim()) continue;
      try {
        const message = deserializeMessage(line);
        handleMessage(message);
      } catch (err) {
        console.error("[bus:client] Failed to parse message:", err);
      }
    }
  }

  function scheduleReconnect(): void {
    if (!reconnect || reconnectTimer) return;

    reconnectTimer = setTimeout(async () => {
      reconnectTimer = null;
      try {
        await client.connect();
      } catch {
        scheduleReconnect();
      }
    }, reconnectDelayMs);
  }

  const client: BusClient = {
    async connect(): Promise<void> {
      if (connected) return;

      return new Promise((resolve, reject) => {
        Bun.connect({
          unix: socketPath,
          socket: {
            open(sock) {
              socket = sock;
              connected = true;
              resolve();
            },

            data(_socket, data) {
              processData(data.toString());
            },

            close() {
              connected = false;
              socket = null;

              // Reject all pending requests
              for (const [id, pending] of pendingRequests) {
                clearTimeout(pending.timeout);
                pending.reject(new Error("Connection closed"));
                pendingRequests.delete(id);
              }

              scheduleReconnect();
            },

            error(_socket, error) {
              connected = false;
              reject(error);
            },
          },
        });
      });
    },

    async disconnect(): Promise<void> {
      if (reconnectTimer) {
        clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }

      if (socket) {
        socket.end();
        socket = null;
      }

      connected = false;
    },

    async send(type: BusMessageType, payload: unknown, target?: string): Promise<void> {
      if (!socket || !connected) {
        throw new Error("Not connected to bus");
      }

      const message = createMessage(type, clientId, payload, target ? { target } : undefined);
      socket.write(serializeMessage(message));
    },

    async request(
      type: BusMessageType,
      payload: unknown,
      target?: string,
      timeoutMs = DEFAULT_TIMEOUT
    ): Promise<BusMessage> {
      if (!socket || !connected) {
        throw new Error("Not connected to bus");
      }

      const message = createMessage(type, clientId, payload, target ? { target } : undefined);

      return new Promise((resolve, reject) => {
        const timeout = setTimeout(() => {
          pendingRequests.delete(message.id);
          reject(new Error(`Request timeout after ${timeoutMs}ms`));
        }, timeoutMs);

        pendingRequests.set(message.id, { resolve, reject, timeout });

        // Socket is guaranteed to exist here due to the check above
        socket?.write(serializeMessage(message));
      });
    },

    onMessage(handler: MessageHandler): () => void {
      handlers.push(handler);
      return () => {
        const index = handlers.indexOf(handler);
        if (index > -1) {
          handlers.splice(index, 1);
        }
      };
    },

    isConnected(): boolean {
      return connected;
    },
  };

  return client;
}
