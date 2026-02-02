/**
 * @artemis/bridge-discord - Types
 *
 * Type definitions for Discord Bridge.
 */

import type { ContentType } from "@artemis/core";
import type {
  ChannelType,
  DMChannel,
  Message as DiscordMessage,
  GuildMember,
  TextChannel,
  ThreadChannel,
  User,
} from "discord.js";

// Discord connection state
export type ConnectionState =
  | "disconnected"
  | "connecting"
  | "connected"
  | "ready"
  | "reconnecting"
  | "error";

// Discord message types we handle
export type DiscordMessageType =
  | "text"
  | "image"
  | "video"
  | "audio"
  | "file"
  | "embed"
  | "sticker"
  | "reply"
  | "slash_command"
  | "unknown";

// Supported text channel types
export type SupportedTextChannel = TextChannel | DMChannel | ThreadChannel;

// Raw Discord message wrapper
export interface DiscordRawMessage {
  id: string;
  channelId: string;
  guildId: string | null;
  author: {
    id: string;
    username: string;
    discriminator: string;
    bot: boolean;
    globalName: string | null;
  };
  content: string;
  timestamp: Date;
  attachments: DiscordAttachment[];
  embeds: DiscordEmbed[];
  stickers: DiscordSticker[];
  reference: MessageReference | null;
  mentions: DiscordMention[];
  channelType: ChannelType;
}

// Discord attachment (images, files, etc.)
export interface DiscordAttachment {
  id: string;
  name: string;
  url: string;
  proxyUrl: string;
  size: number;
  contentType: string | null;
  width: number | null;
  height: number | null;
}

// Discord embed
export interface DiscordEmbed {
  title: string | null;
  description: string | null;
  url: string | null;
  thumbnail: { url: string } | null;
  image: { url: string } | null;
}

// Discord sticker
export interface DiscordSticker {
  id: string;
  name: string;
  url: string;
}

// Message reference (for replies)
export interface MessageReference {
  messageId: string | null;
  channelId: string;
  guildId: string | null;
}

// Discord mention
export interface DiscordMention {
  id: string;
  username: string;
}

// Bridge configuration
export interface DiscordBridgeConfig {
  // Bot token (required)
  token: string;

  // Application ID for slash commands
  applicationId: string;

  // Guild IDs to register commands (empty = global)
  guildIds: string[];

  // Connection settings
  connectTimeoutMs: number;
  retryOnDisconnect: boolean;
  maxRetries: number;
  retryDelayMs: number;

  // Message handling
  ignoreBots: boolean;
  ignoreOwnMessages: boolean;
  respondToDMs: boolean;
  respondToMentions: boolean;
  respondToReplies: boolean;

  // Prefix for text commands (optional, empty = disabled)
  commandPrefix: string;

  // Rate limiting
  messageRateLimitMs: number;

  // Typing indicator
  showTyping: boolean;
  typingDurationMs: number;

  // Message splitting
  maxMessageLength: number;

  // Logging
  logLevel: "silent" | "error" | "warn" | "info" | "debug";
}

// Default configuration
export const DEFAULT_DISCORD_CONFIG: DiscordBridgeConfig = {
  token: "",
  applicationId: "",
  guildIds: [],
  connectTimeoutMs: 30000,
  retryOnDisconnect: true,
  maxRetries: 5,
  retryDelayMs: 5000,
  ignoreBots: true,
  ignoreOwnMessages: true,
  respondToDMs: true,
  respondToMentions: true,
  respondToReplies: true,
  commandPrefix: "",
  messageRateLimitMs: 500,
  showTyping: true,
  typingDurationMs: 5000,
  maxMessageLength: 2000,
  logLevel: "info",
};

// Bridge events
export type BridgeEventType =
  | "connection_update"
  | "ready"
  | "guild_create"
  | "guild_delete"
  | "message_received"
  | "message_sent"
  | "interaction_received"
  | "error";

export interface BridgeEvent {
  type: BridgeEventType;
  timestamp: number;
  data?: Record<string, unknown>;
}

export type BridgeEventHandler = (event: BridgeEvent) => void | Promise<void>;

// Message send options
export interface SendMessageOptions {
  reply?: boolean;
  replyMessageId?: string;
  embeds?: DiscordEmbed[];
  files?: SendFileOptions[];
  ephemeral?: boolean; // For slash command responses
}

export interface SendFileOptions {
  name: string;
  data: Buffer | string;
  contentType?: string;
}

// Slash command definition
export interface SlashCommand {
  name: string;
  description: string;
  options?: SlashCommandOption[];
}

export interface SlashCommandOption {
  name: string;
  description: string;
  type: "string" | "integer" | "boolean" | "user" | "channel" | "role";
  required?: boolean;
  choices?: { name: string; value: string | number }[];
}

// Helper to convert Discord user to user ID
export function discordUserToId(user: User | GuildMember): string {
  if ("user" in user) {
    return user.user.id;
  }
  return user.id;
}

// Helper to convert Discord message to raw format
export function messageToRaw(msg: DiscordMessage): DiscordRawMessage {
  return {
    id: msg.id,
    channelId: msg.channelId,
    guildId: msg.guildId,
    author: {
      id: msg.author.id,
      username: msg.author.username,
      discriminator: msg.author.discriminator,
      bot: msg.author.bot,
      globalName: msg.author.globalName,
    },
    content: msg.content,
    timestamp: msg.createdAt,
    attachments: msg.attachments.map((a) => ({
      id: a.id,
      name: a.name,
      url: a.url,
      proxyUrl: a.proxyURL,
      size: a.size,
      contentType: a.contentType,
      width: a.width,
      height: a.height,
    })),
    embeds: msg.embeds.map((e) => ({
      title: e.title,
      description: e.description,
      url: e.url,
      thumbnail: e.thumbnail ? { url: e.thumbnail.url } : null,
      image: e.image ? { url: e.image.url } : null,
    })),
    stickers: msg.stickers.map((s) => ({
      id: s.id,
      name: s.name,
      url: s.url,
    })),
    reference: msg.reference
      ? {
          messageId: msg.reference.messageId ?? null,
          channelId: msg.reference.channelId,
          guildId: msg.reference.guildId ?? null,
        }
      : null,
    mentions: msg.mentions.users.map((u) => ({
      id: u.id,
      username: u.username,
    })),
    channelType: msg.channel.type,
  };
}

// Helper to determine message type
export function getMessageType(msg: DiscordRawMessage): DiscordMessageType {
  // Check for attachments first
  if (msg.attachments.length > 0) {
    const first = msg.attachments[0];
    if (!first) return "file";

    const contentType = first.contentType ?? "";

    if (contentType.startsWith("image/")) return "image";
    if (contentType.startsWith("video/")) return "video";
    if (contentType.startsWith("audio/")) return "audio";
    return "file";
  }

  // Check for stickers
  if (msg.stickers.length > 0) return "sticker";

  // Check for embeds
  if (msg.embeds.length > 0) return "embed";

  // Check for reply
  if (msg.reference) return "reply";

  // Default to text
  if (msg.content) return "text";

  return "unknown";
}

// Helper to extract text content
export function extractTextContent(msg: DiscordRawMessage): string {
  return msg.content;
}

// Map Discord message type to NMF content type
export function mapToContentType(discordType: DiscordMessageType): ContentType {
  switch (discordType) {
    case "text":
    case "reply":
    case "slash_command":
    case "embed":
      return "text";
    case "image":
    case "sticker":
      return "image";
    case "video":
      return "video";
    case "audio":
      return "audio";
    case "file":
      return "file";
    default:
      return "text";
  }
}

// Check if channel is a DM
export function isDMChannel(channelType: ChannelType): boolean {
  return channelType === 1; // ChannelType.DM
}

// Check if channel is a guild text channel
export function isGuildTextChannel(channelType: ChannelType): boolean {
  return channelType === 0; // ChannelType.GuildText
}

// Check if channel is a thread
export function isThreadChannel(channelType: ChannelType): boolean {
  return (
    channelType === 11 || // ChannelType.PublicThread
    channelType === 12 // ChannelType.PrivateThread
  );
}
