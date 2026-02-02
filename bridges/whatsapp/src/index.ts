/**
 * @artemis/bridge-whatsapp
 *
 * WhatsApp Bridge using Baileys.
 * Runs as isolated process, only translates messages to/from NMF.
 *
 * Features:
 * - WhatsApp Web multi-device support via Baileys
 * - Message normalization to NMF format
 * - Integration with Artemis message bus
 * - Session persistence
 * - Rate limiting for outgoing messages
 * - Connection retry with exponential backoff
 *
 * Usage:
 * ```typescript
 * import { createWhatsAppBridge } from "@artemis/bridge-whatsapp";
 *
 * const bridge = await createWhatsAppBridge({
 *   whatsapp: {
 *     sessionDir: "./data/whatsapp",
 *     sessionId: "my-session",
 *     printQRInTerminal: true,
 *   },
 *   onMessage: async (message) => {
 *     console.log("Received:", message);
 *   },
 * });
 *
 * await bridge.start();
 * // Scan QR code...
 *
 * // Send a message
 * await bridge.getClient().sendText("628123456789", "Hello from Artemis!");
 * ```
 */

export const VERSION = "0.1.0";

// Types
export type {
  ConnectionState,
  WhatsAppMessageType,
  WhatsAppRawMessage,
  WhatsAppBridgeConfig,
  BridgeEventType,
  BridgeEvent,
  BridgeEventHandler,
  SendMessageOptions,
} from "./types.js";

export {
  DEFAULT_WHATSAPP_CONFIG,
  jidToUserId,
  userIdToJid,
  getMessageType,
  extractTextContent,
  mapToContentType,
} from "./types.js";

// Message Normalizer
export type { MessageNormalizer, MediaInfo } from "./normalizer.js";
export { createMessageNormalizer } from "./normalizer.js";

// WhatsApp Client
export type { WhatsAppClient } from "./client.js";
export { createWhatsAppClient } from "./client.js";

// Bridge
export type { WhatsAppBridge, BridgeStatus, BridgeOptions } from "./bridge.js";
export { createWhatsAppBridge } from "./bridge.js";

// Service entry point
export async function startWhatsAppBridge(): Promise<void> {
  console.log(`WhatsApp Bridge v${VERSION} starting...`);

  // Load config from environment
  const config: {
    whatsapp: Partial<import("./types.js").WhatsAppBridgeConfig>;
    bus?: { socketPath: string; clientId: string };
  } = {
    whatsapp: {
      sessionDir: process.env.WA_SESSION_DIR ?? "./data/whatsapp",
      sessionId: process.env.WA_SESSION_ID ?? "artemis-wa",
      printQRInTerminal: process.env.WA_PRINT_QR !== "false",
      logLevel: (process.env.WA_LOG_LEVEL ?? "info") as
        | "silent"
        | "error"
        | "warn"
        | "info"
        | "debug",
    },
  };

  if (process.env.BUS_SOCKET_PATH) {
    config.bus = {
      socketPath: process.env.BUS_SOCKET_PATH,
      clientId: "bridge-whatsapp",
    };
  }

  // Dynamic import to avoid circular dependency at module load
  const { createWhatsAppBridge: createBridge } = await import("./bridge.js");
  const bridge = await createBridge(config);

  // Handle shutdown signals
  const shutdown = async () => {
    console.log("Shutting down WhatsApp Bridge...");
    await bridge.stop();
    process.exit(0);
  };

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);

  // Log events
  bridge.onEvent((event: { type: string; data?: Record<string, unknown> }) => {
    console.log(`[WhatsApp] ${event.type}`, event.data ?? "");
  });

  // Start bridge
  await bridge.start();
  console.log(`WhatsApp Bridge connected. State: ${bridge.getStatus().whatsappState}`);
}

// Run if executed directly
if (import.meta.main) {
  startWhatsAppBridge().catch((error) => {
    console.error("Failed to start WhatsApp Bridge:", error);
    process.exit(1);
  });
}
