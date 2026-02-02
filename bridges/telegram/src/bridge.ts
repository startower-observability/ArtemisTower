/**
 * @artemis/bridge-telegram - Bridge Service
 *
 * Main Telegram bridge service.
 */

import type { NormalizedMessage } from "@artemis/core";
import pino from "pino";
import { type TelegramClient, createTelegramClient } from "./client.js";
import { normalizeInbound, normalizeOutbound, splitMessage } from "./normalizer.js";
import { type TelegramSessionManager, createSessionManager } from "./session.js";
import type {
  BridgeEvent,
  BridgeEventHandler,
  TelegramBridgeConfig,
  TelegramRawMessage,
} from "./types.js";
import { DEFAULT_TELEGRAM_CONFIG } from "./types.js";

export interface TelegramBridge {
  /**
   * Start the bridge
   */
  start(): Promise<void>;

  /**
   * Stop the bridge
   */
  stop(): Promise<void>;

  /**
   * Get bridge status
   */
  getStatus(): BridgeStatus;

  /**
   * Send a response through the bridge
   */
  sendResponse(message: NormalizedMessage): Promise<boolean>;

  /**
   * Subscribe to incoming messages (normalized)
   */
  onMessage(handler: (msg: NormalizedMessage) => void | Promise<void>): () => void;

  /**
   * Subscribe to bridge events
   */
  onEvent(handler: BridgeEventHandler): () => void;

  /**
   * Get the Telegram client
   */
  getClient(): TelegramClient;

  /**
   * Get session manager
   */
  getSessionManager(): TelegramSessionManager;
}

export interface BridgeStatus {
  connected: boolean;
  state: string;
  botId: number | null;
  botUsername: string | null;
  activeSessions: number;
  uptime: number;
}

export interface TelegramBridgeOptions {
  config: Partial<TelegramBridgeConfig>;
  dataDir?: string;
}

/**
 * Create a Telegram bridge instance
 */
export function createTelegramBridge(options: TelegramBridgeOptions): TelegramBridge {
  const { config, dataDir = "./data/telegram" } = options;

  const fullConfig: TelegramBridgeConfig = { ...DEFAULT_TELEGRAM_CONFIG, ...config };
  const logger = pino({ level: fullConfig.logLevel });

  // Components
  const client = createTelegramClient(fullConfig);
  const sessionManager = createSessionManager({ dataDir });

  // Event handlers
  const messageHandlers = new Set<(msg: NormalizedMessage) => void | Promise<void>>();
  const eventHandlers = new Set<BridgeEventHandler>();

  // State
  const startTime = Date.now();
  let isRunning = false;

  function emitEvent(event: BridgeEvent): void {
    for (const handler of eventHandlers) {
      try {
        handler(event);
      } catch (error) {
        logger.error({ error }, "Error in event handler");
      }
    }
  }

  // Handle incoming Telegram messages
  async function handleTelegramMessage(rawMsg: TelegramRawMessage): Promise<void> {
    const botId = client.getBotId();
    const botUsername = client.getBotUsername();

    // Get or create session
    const session = sessionManager.getOrCreateSession(
      rawMsg.from?.id ?? rawMsg.chatId,
      rawMsg.from?.username ?? null,
      rawMsg.chatId,
      rawMsg.chatType,
      rawMsg.chatTitle
    );

    // Normalize to NMF
    const normalized = normalizeInbound(rawMsg, {
      session,
      // Only pass optional fields if defined (exactOptionalPropertyTypes)
      ...(botId ? { botId } : {}),
      ...(botUsername ? { botUsername } : {}),
    });

    // Increment message count
    sessionManager.incrementMessageCount(session.sessionId);

    logger.debug(
      {
        messageId: normalized.id,
        sessionId: session.sessionId,
        userId: rawMsg.from?.id,
      },
      "Message normalized"
    );

    // Show typing indicator
    await client.sendTyping(rawMsg.chatId);

    // Call handlers
    for (const handler of messageHandlers) {
      try {
        await handler(normalized);
      } catch (error) {
        logger.error({ error, messageId: normalized.id }, "Error in message handler");
      }
    }
  }

  // Set up client message handler
  client.onMessage(handleTelegramMessage);

  // Forward client events
  client.onEvent((event) => {
    emitEvent(event);
  });

  return {
    async start(): Promise<void> {
      if (isRunning) {
        logger.warn("Bridge already running");
        return;
      }

      logger.info("Starting Telegram bridge...");

      // Load sessions
      await sessionManager.load();

      // Start client
      await client.start();

      isRunning = true;
      logger.info("Telegram bridge started");
    },

    async stop(): Promise<void> {
      if (!isRunning) {
        return;
      }

      logger.info("Stopping Telegram bridge...");

      // Save sessions
      await sessionManager.save();

      // Stop client
      await client.stop();

      isRunning = false;
      logger.info("Telegram bridge stopped");
    },

    getStatus(): BridgeStatus {
      const state = client.getState();
      return {
        connected: state === "polling" || state === "connected",
        state,
        botId: client.getBotId(),
        botUsername: client.getBotUsername(),
        activeSessions: sessionManager.getActiveSessions().length,
        uptime: Date.now() - startTime,
      };
    },

    async sendResponse(message: NormalizedMessage): Promise<boolean> {
      if (message.channel !== "telegram") {
        logger.warn({ channel: message.channel }, "Message not for Telegram channel");
        return false;
      }

      // Get chat ID from metadata or session
      const chatId =
        (message.metadata.telegramChatId as number) ?? Number(message.session.channelUserId);

      if (!chatId || Number.isNaN(chatId)) {
        logger.error("No valid chat ID in message");
        return false;
      }

      // Convert to Telegram format
      const outbound = normalizeOutbound(message);

      // Split long messages
      const chunks = splitMessage(outbound.text, fullConfig.maxMessageLength);

      try {
        // Get the original message ID for reply
        const originalMessageId = message.metadata.telegramMessageId as number | undefined;

        // Build send options conditionally (exactOptionalPropertyTypes)
        const sendOptions: { parseMode?: "HTML" | "Markdown" | "MarkdownV2" } = {};
        if (outbound.parseMode) {
          sendOptions.parseMode = outbound.parseMode;
        }

        for (let i = 0; i < chunks.length; i++) {
          const chunk = chunks[i];
          if (!chunk) continue;

          // Only reply to the first chunk
          if (i === 0 && originalMessageId) {
            await client.replyToMessage(chatId, originalMessageId, chunk, sendOptions);
          } else {
            await client.sendMessage(chatId, chunk, sendOptions);
          }

          // Small delay between chunks
          if (i < chunks.length - 1) {
            await new Promise((resolve) => setTimeout(resolve, 100));
          }
        }

        logger.debug(
          {
            chatId,
            messageId: message.id,
            chunks: chunks.length,
          },
          "Response sent"
        );

        return true;
      } catch (error) {
        logger.error({ error, chatId }, "Failed to send response");
        return false;
      }
    },

    onMessage(handler: (msg: NormalizedMessage) => void | Promise<void>): () => void {
      messageHandlers.add(handler);
      return () => messageHandlers.delete(handler);
    },

    onEvent(handler: BridgeEventHandler): () => void {
      eventHandlers.add(handler);
      return () => eventHandlers.delete(handler);
    },

    getClient(): TelegramClient {
      return client;
    },

    getSessionManager(): TelegramSessionManager {
      return sessionManager;
    },
  };
}

/**
 * Create and start a Telegram bridge (convenience function)
 */
export async function startTelegramBridge(options: TelegramBridgeOptions): Promise<TelegramBridge> {
  const bridge = createTelegramBridge(options);
  await bridge.start();
  return bridge;
}
