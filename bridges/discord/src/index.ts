/**
 * @artemis/bridge-discord
 *
 * Discord Bridge for ArtemisTower.
 * Integrates with Discord using discord.js.
 *
 * Features:
 * - Message handling (text, images, files, stickers)
 * - Reply threading
 * - Mentions and reactions
 * - DM and guild channel support
 * - Rate limiting
 * - Typing indicators
 */

export const VERSION = "0.1.0";

// Types
export type {
  ConnectionState,
  DiscordMessageType,
  SupportedTextChannel,
  DiscordRawMessage,
  DiscordAttachment,
  DiscordEmbed,
  DiscordSticker,
  MessageReference,
  DiscordMention,
  DiscordBridgeConfig,
  BridgeEventType,
  BridgeEvent,
  BridgeEventHandler,
  SendMessageOptions,
  SendFileOptions,
  SlashCommand,
  SlashCommandOption,
} from "./types.js";

export {
  DEFAULT_DISCORD_CONFIG,
  discordUserToId,
  messageToRaw,
  getMessageType,
  extractTextContent,
  mapToContentType,
  isDMChannel,
  isGuildTextChannel,
  isThreadChannel,
} from "./types.js";

// Session Manager
export type {
  DiscordSession,
  SessionStore,
  DiscordSessionManager,
  SessionManagerOptions,
} from "./session.js";
export { createSessionManager } from "./session.js";

// Normalizer
export type {
  NormalizeOptions,
  DiscordOutboundMessage,
  DiscordOutboundEmbed,
  DiscordOutboundFile,
} from "./normalizer.js";
export {
  normalizeInbound,
  normalizeOutbound,
  splitMessage,
  formatCodeBlock,
  escapeMarkdown,
  createMention,
  createChannelMention,
  createRoleMention,
} from "./normalizer.js";

// Client
export type { DiscordClient } from "./client.js";
export { createDiscordClient } from "./client.js";

// Bridge
export type { DiscordBridge, BridgeStatus, DiscordBridgeOptions } from "./bridge.js";
export { createDiscordBridge, startDiscordBridge } from "./bridge.js";
