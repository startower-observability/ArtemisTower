/**
 * Bus server - listens for connections and routes messages
 */

import { existsSync, unlinkSync } from "node:fs";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import type { Socket, UnixSocketListener } from "bun";
import {
  type BusMessage,
  type MessageHandler,
  createMessage,
  deserializeMessage,
  serializeMessage,
} from "./types.js";

export interface BusServer {
  start(): Promise<void>;
  stop(): Promise<void>;
  broadcast(message: BusMessage): void;
  send(clientId: string, message: BusMessage): boolean;
  onMessage(handler: MessageHandler): () => void;
  getConnectedClients(): string[];
}

export interface BusServerOptions {
  socketPath: string;
  serverId?: string;
}

interface ClientState {
  id: string;
  socket: Socket<ClientData>;
  buffer: string;
}

interface ClientData {
  clientId: string;
}

export function createServer(options: BusServerOptions): BusServer {
  const { socketPath, serverId = "server" } = options;

  const clients = new Map<string, ClientState>();
  const handlers: MessageHandler[] = [];
  let server: UnixSocketListener<ClientData> | null = null;

  function handleMessage(message: BusMessage): void {
    for (const handler of handlers) {
      handler(message).catch((err) => {
        console.error("[bus:server] Handler error:", err);
      });
    }
  }

  function processData(clientId: string, data: string): void {
    const client = clients.get(clientId);
    if (!client) return;

    client.buffer += data;

    // Process complete messages (newline-delimited)
    const lines = client.buffer.split("\n");
    client.buffer = lines.pop() ?? "";

    for (const line of lines) {
      if (!line.trim()) continue;
      try {
        const message = deserializeMessage(line);
        handleMessage(message);
      } catch (err) {
        console.error("[bus:server] Failed to parse message:", err);
      }
    }
  }

  return {
    async start(): Promise<void> {
      // Ensure socket directory exists
      const dir = dirname(socketPath);
      if (!existsSync(dir)) {
        mkdirSync(dir, { recursive: true });
      }

      // Remove existing socket file
      if (existsSync(socketPath)) {
        unlinkSync(socketPath);
      }

      server = Bun.listen<ClientData>({
        unix: socketPath,
        socket: {
          open(socket) {
            const clientId = crypto.randomUUID();
            socket.data = { clientId };
            clients.set(clientId, {
              id: clientId,
              socket,
              buffer: "",
            });

            // Send welcome message
            const welcome = createMessage("event", serverId, {
              type: "connected",
              clientId,
            });
            socket.write(serializeMessage(welcome));
          },

          data(socket, data) {
            const clientId = socket.data.clientId;
            processData(clientId, data.toString());
          },

          close(socket) {
            const clientId = socket.data.clientId;
            clients.delete(clientId);
          },

          error(socket, error) {
            console.error("[bus:server] Socket error:", error);
            const clientId = socket.data.clientId;
            clients.delete(clientId);
          },
        },
      });
    },

    async stop(): Promise<void> {
      if (server) {
        server.stop();
        server = null;
      }

      // Remove socket file
      if (existsSync(socketPath)) {
        unlinkSync(socketPath);
      }

      clients.clear();
    },

    broadcast(message: BusMessage): void {
      const data = serializeMessage(message);
      for (const client of clients.values()) {
        client.socket.write(data);
      }
    },

    send(clientId: string, message: BusMessage): boolean {
      const client = clients.get(clientId);
      if (!client) return false;

      const data = serializeMessage(message);
      client.socket.write(data);
      return true;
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

    getConnectedClients(): string[] {
      return Array.from(clients.keys());
    },
  };
}
