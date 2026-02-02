/**
 * @artemis/bridge-whatsapp - WhatsApp Client
 *
 * Wrapper around Baileys for WhatsApp Web connection.
 * Handles connection lifecycle, message sending/receiving, and events.
 */

import type { NormalizedMessage } from "@artemis/core";
import type { Boom } from "@hapi/boom";
import makeWASocket, {
  DisconnectReason,
  fetchLatestBaileysVersion,
  makeCacheableSignalKeyStore,
  useMultiFileAuthState,
  type WASocket,
  type ConnectionState as BaileysConnectionState,
} from "@whiskeysockets/baileys";
import pino from "pino";
import { type MessageNormalizer, createMessageNormalizer } from "./normalizer.js";
import type {
  BridgeEvent,
  BridgeEventHandler,
  ConnectionState,
  WhatsAppBridgeConfig,
  WhatsAppRawMessage,
} from "./types.js";
import { DEFAULT_WHATSAPP_CONFIG, userIdToJid } from "./types.js";

export interface WhatsAppClient {
  /**
   * Connect to WhatsApp
   */
  connect(): Promise<void>;

  /**
   * Disconnect from WhatsApp
   */
  disconnect(): Promise<void>;

  /**
   * Get current connection state
   */
  getState(): ConnectionState;

  /**
   * Send a message (NMF format)
   */
  sendMessage(message: NormalizedMessage): Promise<WhatsAppRawMessage | null>;

  /**
   * Send a text message directly
   */
  sendText(userId: string, text: string, isGroup?: boolean): Promise<WhatsAppRawMessage | null>;

  /**
   * Subscribe to incoming messages (already normalized)
   */
  onMessage(handler: (message: NormalizedMessage) => void | Promise<void>): () => void;

  /**
   * Subscribe to bridge events
   */
  onEvent(handler: BridgeEventHandler): () => void;

  /**
   * Get the internal socket (for advanced usage)
   */
  getSocket(): WASocket | null;

  /**
   * Logout and clear session
   */
  logout(): Promise<void>;
}

/**
 * Create a WhatsApp client instance
 */
export async function createWhatsAppClient(
  config: Partial<WhatsAppBridgeConfig> = {}
): Promise<WhatsAppClient> {
  const fullConfig: WhatsAppBridgeConfig = { ...DEFAULT_WHATSAPP_CONFIG, ...config };

  // Setup logger
  const logger = pino({
    level: fullConfig.logLevel,
  });

  // State
  let socket: WASocket | null = null;
  let connectionState: ConnectionState = "disconnected";
  let retryCount = 0;
  const sessionId = fullConfig.sessionId;

  // Event handlers
  const eventHandlers = new Set<BridgeEventHandler>();
  const messageHandlers = new Set<(message: NormalizedMessage) => void | Promise<void>>();

  // Message normalizer
  const normalizer: MessageNormalizer = createMessageNormalizer();

  // Rate limiting for outgoing messages
  let lastMessageTime = 0;

  async function emitEvent(event: BridgeEvent): Promise<void> {
    for (const handler of eventHandlers) {
      try {
        await handler(event);
      } catch (error) {
        logger.error({ error }, "Error in event handler");
      }
    }
  }

  async function emitMessage(message: NormalizedMessage): Promise<void> {
    for (const handler of messageHandlers) {
      try {
        await handler(message);
      } catch (error) {
        logger.error({ error }, "Error in message handler");
      }
    }
  }

  async function connectSocket(): Promise<void> {
    connectionState = "connecting";

    // Get latest Baileys version
    const { version, isLatest } = await fetchLatestBaileysVersion();
    logger.info({ version, isLatest }, "Using Baileys version");

    // Setup auth state
    const { state, saveCreds } = await useMultiFileAuthState(
      `${fullConfig.sessionDir}/${fullConfig.sessionId}`
    );

    // Create socket
    socket = makeWASocket({
      version,
      logger,
      printQRInTerminal: fullConfig.printQRInTerminal,
      auth: {
        creds: state.creds,
        keys: makeCacheableSignalKeyStore(state.keys, logger),
      },
      generateHighQualityLinkPreview: true,
      getMessage: async () => undefined, // We don't store messages
    });

    // Handle connection updates
    socket.ev.on("connection.update", async (update: Partial<BaileysConnectionState>) => {
      const { connection, lastDisconnect, qr } = update;

      if (qr) {
        connectionState = "qr_pending";
        await emitEvent({
          type: "qr_received",
          timestamp: Date.now(),
          data: { qr },
        });
      }

      if (connection === "close") {
        const statusCode = (lastDisconnect?.error as Boom)?.output?.statusCode;
        const shouldReconnect =
          statusCode !== DisconnectReason.loggedOut && fullConfig.retryOnDisconnect;

        logger.info({ statusCode, shouldReconnect, retryCount }, "Connection closed");

        connectionState = statusCode === DisconnectReason.loggedOut ? "logged_out" : "disconnected";

        await emitEvent({
          type: "connection_update",
          timestamp: Date.now(),
          data: { state: connectionState, statusCode },
        });

        if (shouldReconnect && retryCount < fullConfig.maxRetries) {
          retryCount++;
          logger.info({ retryCount }, "Reconnecting...");
          setTimeout(() => connectSocket(), fullConfig.retryDelayMs);
        }
      } else if (connection === "open") {
        connectionState = "connected";
        retryCount = 0;
        logger.info("Connected to WhatsApp");

        await emitEvent({
          type: "connection_update",
          timestamp: Date.now(),
          data: { state: connectionState },
        });
      }
    });

    // Save credentials on update
    socket.ev.on("creds.update", async () => {
      await saveCreds();
      await emitEvent({
        type: "credentials_updated",
        timestamp: Date.now(),
      });
    });

    // Handle incoming messages
    socket.ev.on("messages.upsert", async ({ messages, type }) => {
      if (type !== "notify") return;

      for (const msg of messages) {
        // Apply filters
        if (fullConfig.ignoreOwnMessages && msg.key.fromMe) continue;
        if (fullConfig.ignoreBroadcasts && msg.key.remoteJid === "status@broadcast") continue;
        if (fullConfig.ignoreStatus && msg.key.remoteJid?.endsWith("@broadcast")) continue;
        if (fullConfig.ignoreGroups && msg.key.remoteJid?.endsWith("@g.us")) continue;

        // Normalize message
        const normalized = normalizer.toNormalized(msg as WhatsAppRawMessage, sessionId);

        if (normalized) {
          await emitEvent({
            type: "message_received",
            timestamp: Date.now(),
            data: { messageId: normalized.id, from: normalized.session.channelUserId },
          });

          await emitMessage(normalized);
        }
      }
    });

    // Handle message status updates
    socket.ev.on("messages.update", async (updates) => {
      for (const update of updates) {
        await emitEvent({
          type: "message_status",
          timestamp: Date.now(),
          data: {
            messageId: update.key.id,
            status: update.update.status,
          },
        });
      }
    });
  }

  async function rateLimitedSend<T>(fn: () => Promise<T>): Promise<T> {
    const now = Date.now();
    const elapsed = now - lastMessageTime;
    const waitTime = fullConfig.messageRateLimitMs - elapsed;

    if (waitTime > 0) {
      await new Promise((resolve) => setTimeout(resolve, waitTime));
    }

    lastMessageTime = Date.now();
    return fn();
  }

  return {
    async connect(): Promise<void> {
      if (connectionState === "connected" || connectionState === "connecting") {
        return;
      }

      await connectSocket();

      // Wait for connection with timeout
      // Use a getter function to check state since it changes asynchronously
      const getState = () => connectionState;
      const startTime = Date.now();
      while (
        getState() !== "connected" &&
        getState() !== "logged_out" &&
        Date.now() - startTime < fullConfig.connectTimeoutMs
      ) {
        await new Promise((resolve) => setTimeout(resolve, 500));
      }

      if (getState() !== "connected") {
        throw new Error(`Connection timeout. State: ${getState()}`);
      }
    },

    async disconnect(): Promise<void> {
      if (socket) {
        socket.end(undefined);
        socket = null;
      }
      connectionState = "disconnected";
    },

    getState(): ConnectionState {
      return connectionState;
    },

    async sendMessage(message: NormalizedMessage): Promise<WhatsAppRawMessage | null> {
      if (!socket || connectionState !== "connected") {
        throw new Error("Not connected to WhatsApp");
      }

      const { jid, content } = normalizer.fromNormalized(message);
      const sock = socket;

      return rateLimitedSend(async () => {
        const result = await sock.sendMessage(
          jid,
          content as Parameters<typeof sock.sendMessage>[1]
        );

        await emitEvent({
          type: "message_sent",
          timestamp: Date.now(),
          data: { messageId: result?.key.id, to: jid },
        });

        return result as WhatsAppRawMessage | null;
      });
    },

    async sendText(
      userId: string,
      text: string,
      isGroup = false
    ): Promise<WhatsAppRawMessage | null> {
      if (!socket || connectionState !== "connected") {
        throw new Error("Not connected to WhatsApp");
      }

      const jid = userIdToJid(userId, isGroup);
      const sock = socket;

      return rateLimitedSend(async () => {
        const result = await sock.sendMessage(jid, { text });

        await emitEvent({
          type: "message_sent",
          timestamp: Date.now(),
          data: { messageId: result?.key.id, to: jid },
        });

        return result as WhatsAppRawMessage | null;
      });
    },

    onMessage(handler: (message: NormalizedMessage) => void | Promise<void>): () => void {
      messageHandlers.add(handler);
      return () => messageHandlers.delete(handler);
    },

    onEvent(handler: BridgeEventHandler): () => void {
      eventHandlers.add(handler);
      return () => eventHandlers.delete(handler);
    },

    getSocket(): WASocket | null {
      return socket;
    },

    async logout(): Promise<void> {
      if (socket) {
        await socket.logout();
        socket = null;
      }
      connectionState = "logged_out";
    },
  };
}
