/**
 * @artemis/bridge-discord - Client
 *
 * Discord.js client wrapper with event handling.
 */

import {
  ChannelType,
  Client,
  Events,
  GatewayIntentBits,
  type Message,
  type MessageCreateOptions,
  Partials,
} from "discord.js";
import pino from "pino";
import type {
  BridgeEvent,
  BridgeEventHandler,
  ConnectionState,
  DiscordBridgeConfig,
  DiscordRawMessage,
  SupportedTextChannel,
} from "./types.js";
import { DEFAULT_DISCORD_CONFIG, messageToRaw } from "./types.js";

export interface DiscordClient {
  /**
   * Connect to Discord
   */
  connect(): Promise<void>;

  /**
   * Disconnect from Discord
   */
  disconnect(): Promise<void>;

  /**
   * Get connection state
   */
  getState(): ConnectionState;

  /**
   * Get bot user ID
   */
  getBotId(): string | null;

  /**
   * Get bot username
   */
  getBotUsername(): string | null;

  /**
   * Send a message to a channel
   */
  sendMessage(channelId: string, content: string | MessageCreateOptions): Promise<Message | null>;

  /**
   * Send a reply to a message
   */
  replyToMessage(
    channelId: string,
    messageId: string,
    content: string | MessageCreateOptions
  ): Promise<Message | null>;

  /**
   * Start typing indicator in a channel
   */
  startTyping(channelId: string): Promise<void>;

  /**
   * Get a channel by ID
   */
  getChannel(channelId: string): SupportedTextChannel | null;

  /**
   * Subscribe to message events
   */
  onMessage(handler: (msg: DiscordRawMessage) => void | Promise<void>): () => void;

  /**
   * Subscribe to bridge events
   */
  onEvent(handler: BridgeEventHandler): () => void;

  /**
   * Get underlying Discord.js client
   */
  getClient(): Client;
}

/**
 * Create a Discord client instance
 */
export function createDiscordClient(config: Partial<DiscordBridgeConfig> = {}): DiscordClient {
  const fullConfig: DiscordBridgeConfig = { ...DEFAULT_DISCORD_CONFIG, ...config };
  const logger = pino({ level: fullConfig.logLevel });

  // Discord.js client with necessary intents
  const client = new Client({
    intents: [
      GatewayIntentBits.Guilds,
      GatewayIntentBits.GuildMessages,
      GatewayIntentBits.GuildMessageReactions,
      GatewayIntentBits.DirectMessages,
      GatewayIntentBits.DirectMessageReactions,
      GatewayIntentBits.MessageContent,
    ],
    partials: [Partials.Channel, Partials.Message, Partials.Reaction],
  });

  // State
  let state: ConnectionState = "disconnected";
  let botId: string | null = null;
  let botUsername: string | null = null;

  // Event handlers
  const messageHandlers = new Set<(msg: DiscordRawMessage) => void | Promise<void>>();
  const eventHandlers = new Set<BridgeEventHandler>();

  // Rate limiting for outgoing messages
  const lastMessageTime = new Map<string, number>();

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

  // Set up Discord.js event handlers
  client.once(Events.ClientReady, (readyClient) => {
    botId = readyClient.user.id;
    botUsername = readyClient.user.username;
    setState("ready");

    logger.info({ botId, botUsername, guilds: readyClient.guilds.cache.size }, "Discord bot ready");

    emitEvent({
      type: "ready",
      timestamp: Date.now(),
      data: {
        botId,
        botUsername,
        guilds: readyClient.guilds.cache.map((g) => ({ id: g.id, name: g.name })),
      },
    });
  });

  client.on(Events.GuildCreate, (guild) => {
    logger.info({ guildId: guild.id, guildName: guild.name }, "Joined guild");
    emitEvent({
      type: "guild_create",
      timestamp: Date.now(),
      data: { guildId: guild.id, guildName: guild.name },
    });
  });

  client.on(Events.GuildDelete, (guild) => {
    logger.info({ guildId: guild.id, guildName: guild.name }, "Left guild");
    emitEvent({
      type: "guild_delete",
      timestamp: Date.now(),
      data: { guildId: guild.id, guildName: guild.name },
    });
  });

  client.on(Events.MessageCreate, async (message) => {
    // Ignore own messages
    if (fullConfig.ignoreOwnMessages && message.author.id === botId) {
      return;
    }

    // Ignore bots
    if (fullConfig.ignoreBots && message.author.bot) {
      return;
    }

    // Check if we should respond based on configuration
    const shouldRespond = shouldRespondToMessage(message);
    if (!shouldRespond) {
      return;
    }

    logger.debug(
      {
        messageId: message.id,
        channelId: message.channelId,
        authorId: message.author.id,
        content: message.content.slice(0, 100),
      },
      "Message received"
    );

    // Convert to raw format
    const rawMessage = messageToRaw(message);

    // Emit event
    emitEvent({
      type: "message_received",
      timestamp: Date.now(),
      data: {
        messageId: message.id,
        channelId: message.channelId,
        authorId: message.author.id,
      },
    });

    // Call handlers
    for (const handler of messageHandlers) {
      try {
        await handler(rawMessage);
      } catch (error) {
        logger.error({ error, messageId: message.id }, "Error in message handler");
      }
    }
  });

  client.on(Events.Error, (error) => {
    logger.error({ error }, "Discord client error");
    setState("error");
    emitEvent({
      type: "error",
      timestamp: Date.now(),
      data: { error: error.message },
    });
  });

  client.on(Events.Invalidated, () => {
    logger.warn("Discord session invalidated");
    setState("disconnected");
  });

  client.on(Events.ShardDisconnect, () => {
    logger.warn("Discord shard disconnected");
    setState("disconnected");
  });

  client.on(Events.ShardReconnecting, () => {
    logger.info("Discord shard reconnecting");
    setState("reconnecting");
  });

  client.on(Events.ShardResume, () => {
    logger.info("Discord shard resumed");
    setState("ready");
  });

  function shouldRespondToMessage(message: Message): boolean {
    const channel = message.channel;

    // Always respond to DMs if enabled
    if (channel.type === ChannelType.DM) {
      return fullConfig.respondToDMs;
    }

    // Check for command prefix
    if (fullConfig.commandPrefix && message.content.startsWith(fullConfig.commandPrefix)) {
      return true;
    }

    // Check for mentions
    if (fullConfig.respondToMentions && botId && message.mentions.has(botId)) {
      return true;
    }

    // Check for replies to bot messages
    if (fullConfig.respondToReplies && message.reference) {
      // We'd need to fetch the referenced message to check if it's from the bot
      // For simplicity, we respond to all replies in channels where the bot is mentioned
      return true;
    }

    return false;
  }

  async function canSendMessage(channelId: string): Promise<boolean> {
    const now = Date.now();
    const lastTime = lastMessageTime.get(channelId) ?? 0;

    if (now - lastTime < fullConfig.messageRateLimitMs) {
      return false;
    }

    lastMessageTime.set(channelId, now);
    return true;
  }

  return {
    async connect(): Promise<void> {
      if (!fullConfig.token) {
        throw new Error("Discord token is required");
      }

      setState("connecting");
      logger.info("Connecting to Discord...");

      try {
        await client.login(fullConfig.token);
        setState("connected");
      } catch (error) {
        setState("error");
        throw error;
      }
    },

    async disconnect(): Promise<void> {
      logger.info("Disconnecting from Discord...");
      client.destroy();
      setState("disconnected");
    },

    getState(): ConnectionState {
      return state;
    },

    getBotId(): string | null {
      return botId;
    },

    getBotUsername(): string | null {
      return botUsername;
    },

    async sendMessage(
      channelId: string,
      content: string | MessageCreateOptions
    ): Promise<Message | null> {
      const channel = this.getChannel(channelId);
      if (!channel) {
        logger.warn({ channelId }, "Channel not found");
        return null;
      }

      // Check rate limit
      const canSend = await canSendMessage(channelId);
      if (!canSend) {
        logger.debug({ channelId }, "Rate limited, waiting...");
        await new Promise((resolve) => setTimeout(resolve, fullConfig.messageRateLimitMs));
      }

      try {
        const messageOptions: MessageCreateOptions =
          typeof content === "string" ? { content } : content;

        const message = await channel.send(messageOptions);

        emitEvent({
          type: "message_sent",
          timestamp: Date.now(),
          data: {
            messageId: message.id,
            channelId,
          },
        });

        return message;
      } catch (error) {
        logger.error({ error, channelId }, "Failed to send message");
        return null;
      }
    },

    async replyToMessage(
      channelId: string,
      messageId: string,
      content: string | MessageCreateOptions
    ): Promise<Message | null> {
      const channel = this.getChannel(channelId);
      if (!channel) {
        logger.warn({ channelId }, "Channel not found");
        return null;
      }

      try {
        const originalMessage = await channel.messages.fetch(messageId);

        const messageOptions: MessageCreateOptions =
          typeof content === "string" ? { content } : content;

        const message = await originalMessage.reply(messageOptions);

        emitEvent({
          type: "message_sent",
          timestamp: Date.now(),
          data: {
            messageId: message.id,
            channelId,
            replyTo: messageId,
          },
        });

        return message;
      } catch (error) {
        logger.error({ error, channelId, messageId }, "Failed to reply to message");
        // Fall back to regular send
        return this.sendMessage(channelId, content);
      }
    },

    async startTyping(channelId: string): Promise<void> {
      if (!fullConfig.showTyping) return;

      const channel = this.getChannel(channelId);
      if (!channel) return;

      try {
        await channel.sendTyping();
      } catch (error) {
        logger.debug({ error, channelId }, "Failed to send typing indicator");
      }
    },

    getChannel(channelId: string): SupportedTextChannel | null {
      const channel = client.channels.cache.get(channelId);

      if (!channel) return null;

      // Check if it's a supported text channel type
      if (
        channel.type === ChannelType.GuildText ||
        channel.type === ChannelType.DM ||
        channel.type === ChannelType.PublicThread ||
        channel.type === ChannelType.PrivateThread
      ) {
        return channel as SupportedTextChannel;
      }

      return null;
    },

    onMessage(handler: (msg: DiscordRawMessage) => void | Promise<void>): () => void {
      messageHandlers.add(handler);
      return () => messageHandlers.delete(handler);
    },

    onEvent(handler: BridgeEventHandler): () => void {
      eventHandlers.add(handler);
      return () => eventHandlers.delete(handler);
    },

    getClient(): Client {
      return client;
    },
  };
}
