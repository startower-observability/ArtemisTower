/**
 * @artemis/bridge-discord - Bridge Service
 *
 * Main Discord bridge that connects to the message bus.
 */

import type { NormalizedMessage } from "@artemis/core";
import pino from "pino";
import { type DiscordClient, createDiscordClient } from "./client.js";
import { normalizeInbound, normalizeOutbound, splitMessage } from "./normalizer.js";
import { type DiscordSessionManager, createSessionManager } from "./session.js";
import type {
  BridgeEvent,
  BridgeEventHandler,
  DiscordBridgeConfig,
  DiscordRawMessage,
} from "./types.js";
import { DEFAULT_DISCORD_CONFIG } from "./types.js";

export interface DiscordBridge {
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
   * Get the Discord client
   */
  getClient(): DiscordClient;

  /**
   * Get session manager
   */
  getSessionManager(): DiscordSessionManager;
}

export interface BridgeStatus {
  connected: boolean;
  state: string;
  botId: string | null;
  botUsername: string | null;
  activeSessions: number;
  uptime: number;
}

export interface DiscordBridgeOptions {
  config: Partial<DiscordBridgeConfig>;
  dataDir?: string;
}

/**
 * Create a Discord bridge instance
 */
export function createDiscordBridge(options: DiscordBridgeOptions): DiscordBridge {
  const { config, dataDir = "./data/discord" } = options;

  const fullConfig: DiscordBridgeConfig = { ...DEFAULT_DISCORD_CONFIG, ...config };
  const logger = pino({ level: fullConfig.logLevel });

  // Components
  const client = createDiscordClient(fullConfig);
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

  // Handle incoming Discord messages
  async function handleDiscordMessage(rawMsg: DiscordRawMessage): Promise<void> {
    const botId = client.getBotId();

    // Get or create session
    const session = sessionManager.getOrCreateSession(
      rawMsg.author.id,
      rawMsg.author.username,
      rawMsg.channelId,
      rawMsg.guildId
    );

    // Normalize to NMF
    const normalized = normalizeInbound(rawMsg, {
      session,
      // Only pass botId if it's defined (exactOptionalPropertyTypes)
      ...(botId ? { botId } : {}),
    });

    // Increment message count
    sessionManager.incrementMessageCount(session.sessionId);

    logger.debug(
      {
        messageId: normalized.id,
        sessionId: session.sessionId,
        userId: rawMsg.author.id,
      },
      "Message normalized"
    );

    // Show typing indicator
    await client.startTyping(rawMsg.channelId);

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
  client.onMessage(handleDiscordMessage);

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

      logger.info("Starting Discord bridge...");

      // Load sessions
      await sessionManager.load();

      // Connect to Discord
      await client.connect();

      isRunning = true;
      logger.info("Discord bridge started");
    },

    async stop(): Promise<void> {
      if (!isRunning) {
        return;
      }

      logger.info("Stopping Discord bridge...");

      // Save sessions
      await sessionManager.save();

      // Disconnect from Discord
      await client.disconnect();

      isRunning = false;
      logger.info("Discord bridge stopped");
    },

    getStatus(): BridgeStatus {
      const state = client.getState();
      return {
        connected: state === "ready",
        state,
        botId: client.getBotId(),
        botUsername: client.getBotUsername(),
        activeSessions: sessionManager.getActiveSessions().length,
        uptime: Date.now() - startTime,
      };
    },

    async sendResponse(message: NormalizedMessage): Promise<boolean> {
      if (message.channel !== "discord") {
        logger.warn({ channel: message.channel }, "Message not for Discord channel");
        return false;
      }

      // Get channel ID from metadata or session
      const channelId =
        (message.metadata.discordChannelId as string) ?? message.session.channelUserId;

      if (!channelId) {
        logger.error("No channel ID in message");
        return false;
      }

      // Convert to Discord format
      const outbound = normalizeOutbound(message);

      // Split long messages
      const chunks = splitMessage(outbound.content, fullConfig.maxMessageLength);

      try {
        // Get the original message ID for reply
        const originalMessageId = message.metadata.discordMessageId as string | undefined;

        for (let i = 0; i < chunks.length; i++) {
          const chunk = chunks[i];
          if (!chunk) continue;

          // Only reply to the first chunk
          if (i === 0 && originalMessageId && outbound.reply) {
            await client.replyToMessage(channelId, originalMessageId, chunk);
          } else {
            await client.sendMessage(channelId, chunk);
          }

          // Small delay between chunks
          if (i < chunks.length - 1) {
            await new Promise((resolve) => setTimeout(resolve, 200));
          }
        }

        logger.debug(
          {
            channelId,
            messageId: message.id,
            chunks: chunks.length,
          },
          "Response sent"
        );

        return true;
      } catch (error) {
        logger.error({ error, channelId }, "Failed to send response");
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

    getClient(): DiscordClient {
      return client;
    },

    getSessionManager(): DiscordSessionManager {
      return sessionManager;
    },
  };
}

/**
 * Create and start a Discord bridge (convenience function)
 */
export async function startDiscordBridge(options: DiscordBridgeOptions): Promise<DiscordBridge> {
  const bridge = createDiscordBridge(options);
  await bridge.start();
  return bridge;
}
