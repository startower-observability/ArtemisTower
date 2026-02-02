/**
 * High-level message bus abstraction
 */

import { homedir } from "node:os";
import { join } from "node:path";
import { createClient } from "./client.js";
import { createServer } from "./server.js";
import type { BusMessage, BusMessageType, MessageHandler } from "./types.js";

export interface MessageBus {
  /** Start the bus (server mode) or connect (client mode) */
  start(): Promise<void>;
  /** Stop the bus */
  stop(): Promise<void>;
  /** Send a message */
  send(type: BusMessageType, payload: unknown, target?: string): Promise<void>;
  /** Send a message and wait for response */
  request(
    type: BusMessageType,
    payload: unknown,
    target?: string,
    timeoutMs?: number
  ): Promise<BusMessage>;
  /** Subscribe to messages */
  onMessage(handler: MessageHandler): () => void;
  /** Broadcast to all connected clients (server mode only) */
  broadcast?(message: BusMessage): void;
  /** Check if connected/running */
  isRunning(): boolean;
}

export interface MessageBusOptions {
  /** Run as server or client */
  mode: "server" | "client";
  /** Unique identifier for this bus participant */
  id: string;
  /** Socket path (default: ~/.artemis/bus.sock) */
  socketPath?: string;
  /** Auto-reconnect on disconnect (client mode only) */
  reconnect?: boolean;
}

const DEFAULT_SOCKET_PATH = join(homedir(), ".artemis", "bus.sock");

export function createMessageBus(options: MessageBusOptions): MessageBus {
  const { mode, id, socketPath = DEFAULT_SOCKET_PATH, reconnect = true } = options;

  let running = false;

  if (mode === "server") {
    const server = createServer({ socketPath, serverId: id });

    return {
      async start(): Promise<void> {
        await server.start();
        running = true;
      },

      async stop(): Promise<void> {
        await server.stop();
        running = false;
      },

      async send(_type: BusMessageType, _payload: unknown, _target?: string): Promise<void> {
        throw new Error("Server mode does not support send(). Use broadcast() instead.");
      },

      async request(): Promise<BusMessage> {
        throw new Error("Server mode does not support request().");
      },

      onMessage(handler: MessageHandler): () => void {
        return server.onMessage(handler);
      },

      broadcast(message: BusMessage): void {
        server.broadcast(message);
      },

      isRunning(): boolean {
        return running;
      },
    };
  }

  // Client mode
  const client = createClient({ socketPath, clientId: id, reconnect });

  return {
    async start(): Promise<void> {
      await client.connect();
      running = true;
    },

    async stop(): Promise<void> {
      await client.disconnect();
      running = false;
    },

    async send(type: BusMessageType, payload: unknown, target?: string): Promise<void> {
      await client.send(type, payload, target);
    },

    async request(
      type: BusMessageType,
      payload: unknown,
      target?: string,
      timeoutMs?: number
    ): Promise<BusMessage> {
      return client.request(type, payload, target, timeoutMs);
    },

    onMessage(handler: MessageHandler): () => void {
      return client.onMessage(handler);
    },

    isRunning(): boolean {
      return running && client.isConnected();
    },
  };
}
