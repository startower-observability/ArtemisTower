/**
 * @artemis/bridge-whatsapp - Bridge Service
 *
 * Main bridge service that connects WhatsApp to the Artemis message bus.
 * Runs as an isolated process for security.
 */

import { type BusClient, type BusMessage, createClient } from "@artemis/bus";
import type { NormalizedMessage } from "@artemis/core";
import { type WhatsAppClient, createWhatsAppClient } from "./client.js";
import type { BridgeEvent, BridgeEventHandler, WhatsAppBridgeConfig } from "./types.js";

export interface WhatsAppBridge {
  /**
   * Start the bridge
   */
  start(): Promise<void>;

  /**
   * Stop the bridge
   */
  stop(): Promise<void>;

  /**
   * Get the WhatsApp client
   */
  getClient(): WhatsAppClient;

  /**
   * Get bridge status
   */
  getStatus(): BridgeStatus;

  /**
   * Subscribe to bridge events
   */
  onEvent(handler: BridgeEventHandler): () => void;
}

export interface BridgeStatus {
  connected: boolean;
  whatsappState: string;
  busConnected: boolean;
  messagesReceived: number;
  messagesSent: number;
  uptime: number;
  lastError?: string;
}

export interface BridgeOptions {
  whatsapp: Partial<WhatsAppBridgeConfig>;
  bus?: {
    socketPath?: string;
    clientId?: string;
  };
  onMessage?: (message: NormalizedMessage) => void | Promise<void>;
}

/**
 * Create a WhatsApp bridge instance
 */
export async function createWhatsAppBridge(
  options: BridgeOptions = { whatsapp: {} }
): Promise<WhatsAppBridge> {
  const eventHandlers = new Set<BridgeEventHandler>();

  // Statistics
  const stats = {
    messagesReceived: 0,
    messagesSent: 0,
    startTime: 0,
    lastError: undefined as string | undefined,
  };

  // Create WhatsApp client
  const waClient = await createWhatsAppClient(options.whatsapp);

  // Bus client (will be initialized on start)
  let busClient: BusClient | null = null;

  async function emitEvent(event: BridgeEvent): Promise<void> {
    for (const handler of eventHandlers) {
      try {
        await handler(event);
      } catch {
        // Ignore handler errors
      }
    }
  }

  // Handle incoming WhatsApp messages
  waClient.onMessage(async (message: NormalizedMessage) => {
    stats.messagesReceived++;

    // Custom handler if provided
    if (options.onMessage) {
      try {
        await options.onMessage(message);
      } catch (error) {
        stats.lastError = error instanceof Error ? error.message : "Unknown error";
      }
    }

    // Forward to bus if connected
    if (busClient) {
      try {
        // Send in orchestrator-expected format: { type: "inbound", message: NormalizedMessage }
        await busClient.send("message", {
          type: "inbound",
          message,
        });
      } catch (error) {
        stats.lastError = error instanceof Error ? error.message : "Bus send error";
      }
    }
  });

  // Forward WhatsApp events
  waClient.onEvent(async (event) => {
    await emitEvent(event);

    if (event.type === "error") {
      stats.lastError = event.data?.message as string;
    }
  });

  return {
    async start(): Promise<void> {
      stats.startTime = Date.now();

      // Connect to bus first if configured
      if (options.bus?.socketPath) {
        busClient = createClient({
          socketPath: options.bus.socketPath,
          clientId: options.bus.clientId ?? "bridge-whatsapp",
        });

        await busClient.connect();

        // Subscribe to outbound messages from orchestrator
        busClient.onMessage(async (msg: BusMessage) => {
          // Check if this is an outbound message for WhatsApp
          // Orchestrator sends: { type: "outbound", sessionId, channel, message: NormalizedMessage }
          if (msg.type === "message" && msg.payload) {
            const payload = msg.payload as {
              type?: string;
              channel?: string;
              message?: NormalizedMessage;
            };
            if (payload.type === "outbound" && payload.channel === "whatsapp" && payload.message) {
              try {
                await waClient.sendMessage(payload.message);
                stats.messagesSent++;
              } catch (error) {
                stats.lastError = error instanceof Error ? error.message : "Send error";
              }
            }
          }
        });
      }

      // Connect to WhatsApp
      await waClient.connect();
    },

    async stop(): Promise<void> {
      // Disconnect from WhatsApp
      await waClient.disconnect();

      // Disconnect from bus
      if (busClient) {
        await busClient.disconnect();
        busClient = null;
      }
    },

    getClient(): WhatsAppClient {
      return waClient;
    },

    getStatus(): BridgeStatus {
      const status: BridgeStatus = {
        connected: waClient.getState() === "connected",
        whatsappState: waClient.getState(),
        busConnected: busClient !== null,
        messagesReceived: stats.messagesReceived,
        messagesSent: stats.messagesSent,
        uptime: stats.startTime > 0 ? Date.now() - stats.startTime : 0,
      };

      if (stats.lastError) {
        status.lastError = stats.lastError;
      }

      return status;
    },

    onEvent(handler: BridgeEventHandler): () => void {
      eventHandlers.add(handler);
      return () => eventHandlers.delete(handler);
    },
  };
}
