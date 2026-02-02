/**
 * @artemis/bridge-telegram - Client
 *
 * grammY client wrapper with event handling.
 */

import { Bot, type Context } from "grammy";
import pino from "pino";
import type {
  BridgeEvent,
  BridgeEventHandler,
  ConnectionState,
  TelegramBridgeConfig,
  TelegramRawMessage,
} from "./types.js";
import { DEFAULT_TELEGRAM_CONFIG, isGroupChat, mentionsBot, messageToRaw } from "./types.js";

export interface TelegramClient {
  /**
   * Start the bot (polling or webhook)
   */
  start(): Promise<void>;

  /**
   * Stop the bot
   */
  stop(): Promise<void>;

  /**
   * Get connection state
   */
  getState(): ConnectionState;

  /**
   * Get bot user ID
   */
  getBotId(): number | null;

  /**
   * Get bot username
   */
  getBotUsername(): string | null;

  /**
   * Send a text message
   */
  sendMessage(chatId: number, text: string, options?: SendOptions): Promise<number | null>;

  /**
   * Reply to a message
   */
  replyToMessage(
    chatId: number,
    messageId: number,
    text: string,
    options?: SendOptions
  ): Promise<number | null>;

  /**
   * Send typing indicator
   */
  sendTyping(chatId: number): Promise<void>;

  /**
   * Get file URL from file_id
   */
  getFileUrl(fileId: string): Promise<string | null>;

  /**
   * Subscribe to message events
   */
  onMessage(handler: (msg: TelegramRawMessage) => void | Promise<void>): () => void;

  /**
   * Subscribe to bridge events
   */
  onEvent(handler: BridgeEventHandler): () => void;

  /**
   * Get underlying grammY bot
   */
  getBot(): Bot;
}

export interface SendOptions {
  parseMode?: "HTML" | "Markdown" | "MarkdownV2";
  disableWebPagePreview?: boolean;
  disableNotification?: boolean;
}

/**
 * Create a Telegram client instance
 */
export function createTelegramClient(config: Partial<TelegramBridgeConfig> = {}): TelegramClient {
  const fullConfig: TelegramBridgeConfig = { ...DEFAULT_TELEGRAM_CONFIG, ...config };
  const logger = pino({ level: fullConfig.logLevel });

  if (!fullConfig.token) {
    throw new Error("Telegram bot token is required");
  }

  // Create grammY bot
  const bot = new Bot(fullConfig.token);

  // State
  let state: ConnectionState = "disconnected";
  let botId: number | null = null;
  let botUsername: string | null = null;

  // Event handlers
  const messageHandlers = new Set<(msg: TelegramRawMessage) => void | Promise<void>>();
  const eventHandlers = new Set<BridgeEventHandler>();

  // Rate limiting for outgoing messages
  const lastMessageTime = new Map<number, number>();

  function emitEvent(event: BridgeEvent): void {
    for (const handler of eventHandlers) {
      try {
        handler(event);
      } catch (error) {
        logger.error({ error }, "Error in event handler");
      }
    }
  }

  function setState(newState: ConnectionState): void {
    if (state !== newState) {
      state = newState;
      emitEvent({
        type: "connection_update",
        timestamp: Date.now(),
        data: { state: newState },
      });
    }
  }

  function shouldRespondToMessage(msg: TelegramRawMessage): boolean {
    // Ignore bots
    if (fullConfig.ignoreBots && msg.from?.isBot) {
      return false;
    }

    // Ignore channels
    if (fullConfig.ignoreChannels && msg.chatType === "channel") {
      return false;
    }

    // Ignore forwards
    if (fullConfig.ignoreForwards && msg.forwardFrom) {
      return false;
    }

    // Private chats
    if (msg.chatType === "private") {
      return fullConfig.respondToPrivate;
    }

    // Group chats
    if (isGroupChat(msg.chatType)) {
      if (!fullConfig.respondToGroups) {
        return false;
      }

      // In groups, only respond to mentions or replies
      if (fullConfig.respondToMentions && botUsername && mentionsBot(msg, botUsername)) {
        return true;
      }

      if (fullConfig.respondToReplies && msg.replyToMessageId) {
        // We'd need to check if the reply is to a bot message
        // For now, respond to all replies in groups where we're active
        return true;
      }

      // Check for command prefix
      if (fullConfig.commandPrefix && msg.text?.startsWith(fullConfig.commandPrefix)) {
        return true;
      }

      return false;
    }

    return false;
  }

  async function canSendMessage(chatId: number): Promise<boolean> {
    const now = Date.now();
    const lastTime = lastMessageTime.get(chatId) ?? 0;

    if (now - lastTime < fullConfig.messageRateLimitMs) {
      return false;
    }

    lastMessageTime.set(chatId, now);
    return true;
  }

  // Set up message handler
  bot.on("message", async (ctx: Context) => {
    if (!ctx.message) return;

    const rawMsg = messageToRaw(ctx.message);

    // Check if we should respond
    if (!shouldRespondToMessage(rawMsg)) {
      return;
    }

    logger.debug(
      {
        messageId: rawMsg.messageId,
        chatId: rawMsg.chatId,
        fromId: rawMsg.from?.id,
        text: rawMsg.text?.slice(0, 100),
      },
      "Message received"
    );

    // Emit event
    emitEvent({
      type: "message_received",
      timestamp: Date.now(),
      data: {
        messageId: rawMsg.messageId,
        chatId: rawMsg.chatId,
        fromId: rawMsg.from?.id,
      },
    });

    // Call handlers
    for (const handler of messageHandlers) {
      try {
        await handler(rawMsg);
      } catch (error) {
        logger.error({ error, messageId: rawMsg.messageId }, "Error in message handler");
      }
    }
  });

  // Handle errors
  bot.catch((error) => {
    logger.error({ error: error.message }, "Bot error");
    emitEvent({
      type: "error",
      timestamp: Date.now(),
      data: { error: error.message },
    });
  });

  return {
    async start(): Promise<void> {
      setState("connecting");
      logger.info("Starting Telegram bot...");

      try {
        // Get bot info
        const me = await bot.api.getMe();
        botId = me.id;
        botUsername = me.username ?? null;

        logger.info({ botId, botUsername }, "Bot info retrieved");

        // Start polling or webhook
        if (fullConfig.useWebhook && fullConfig.webhookUrl) {
          const webhookOptions: { secret_token?: string } = {};
          if (fullConfig.webhookSecretToken) {
            webhookOptions.secret_token = fullConfig.webhookSecretToken;
          }
          await bot.api.setWebhook(fullConfig.webhookUrl, webhookOptions);
          setState("connected");
          emitEvent({
            type: "webhook_started",
            timestamp: Date.now(),
            data: { url: fullConfig.webhookUrl },
          });
        } else {
          // Start polling
          bot.start({
            drop_pending_updates: true,
            onStart: () => {
              setState("polling");
              emitEvent({
                type: "polling_started",
                timestamp: Date.now(),
              });
              logger.info("Polling started");
            },
          });
        }
      } catch (error) {
        setState("error");
        throw error;
      }
    },

    async stop(): Promise<void> {
      logger.info("Stopping Telegram bot...");

      await bot.stop();

      if (fullConfig.useWebhook) {
        try {
          await bot.api.deleteWebhook();
        } catch {
          // Ignore
        }
      }

      setState("disconnected");
      emitEvent({
        type: "polling_stopped",
        timestamp: Date.now(),
      });

      logger.info("Bot stopped");
    },

    getState(): ConnectionState {
      return state;
    },

    getBotId(): number | null {
      return botId;
    },

    getBotUsername(): string | null {
      return botUsername;
    },

    async sendMessage(chatId: number, text: string, options?: SendOptions): Promise<number | null> {
      // Check rate limit
      const canSend = await canSendMessage(chatId);
      if (!canSend) {
        await new Promise((resolve) => setTimeout(resolve, fullConfig.messageRateLimitMs));
      }

      try {
        // Build options object conditionally (exactOptionalPropertyTypes)
        const sendOptions: Parameters<typeof bot.api.sendMessage>[2] = {};

        const parseMode = options?.parseMode ?? fullConfig.parseMode;
        if (parseMode) {
          sendOptions.parse_mode = parseMode;
        }

        if (options?.disableWebPagePreview) {
          sendOptions.link_preview_options = { is_disabled: true };
        }

        if (options?.disableNotification !== undefined) {
          sendOptions.disable_notification = options.disableNotification;
        }

        const message = await bot.api.sendMessage(chatId, text, sendOptions);

        emitEvent({
          type: "message_sent",
          timestamp: Date.now(),
          data: { messageId: message.message_id, chatId },
        });

        return message.message_id;
      } catch (error) {
        logger.error({ error, chatId }, "Failed to send message");
        return null;
      }
    },

    async replyToMessage(
      chatId: number,
      messageId: number,
      text: string,
      options?: SendOptions
    ): Promise<number | null> {
      try {
        // Build options object conditionally (exactOptionalPropertyTypes)
        const sendOptions: Parameters<typeof bot.api.sendMessage>[2] = {
          reply_parameters: { message_id: messageId },
        };

        const parseMode = options?.parseMode ?? fullConfig.parseMode;
        if (parseMode) {
          sendOptions.parse_mode = parseMode;
        }

        if (options?.disableWebPagePreview) {
          sendOptions.link_preview_options = { is_disabled: true };
        }

        if (options?.disableNotification !== undefined) {
          sendOptions.disable_notification = options.disableNotification;
        }

        const message = await bot.api.sendMessage(chatId, text, sendOptions);

        emitEvent({
          type: "message_sent",
          timestamp: Date.now(),
          data: { messageId: message.message_id, chatId, replyTo: messageId },
        });

        return message.message_id;
      } catch (error) {
        logger.error({ error, chatId, messageId }, "Failed to reply to message");
        // Fall back to regular send
        return this.sendMessage(chatId, text, options);
      }
    },

    async sendTyping(chatId: number): Promise<void> {
      if (!fullConfig.showTyping) return;

      try {
        await bot.api.sendChatAction(chatId, "typing");
      } catch (error) {
        logger.debug({ error, chatId }, "Failed to send typing indicator");
      }
    },

    async getFileUrl(fileId: string): Promise<string | null> {
      try {
        const file = await bot.api.getFile(fileId);
        if (file.file_path) {
          return `https://api.telegram.org/file/bot${fullConfig.token}/${file.file_path}`;
        }
        return null;
      } catch (error) {
        logger.error({ error, fileId }, "Failed to get file URL");
        return null;
      }
    },

    onMessage(handler: (msg: TelegramRawMessage) => void | Promise<void>): () => void {
      messageHandlers.add(handler);
      return () => messageHandlers.delete(handler);
    },

    onEvent(handler: BridgeEventHandler): () => void {
      eventHandlers.add(handler);
      return () => eventHandlers.delete(handler);
    },

    getBot(): Bot {
      return bot;
    },
  };
}
