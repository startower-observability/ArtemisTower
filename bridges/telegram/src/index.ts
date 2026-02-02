/**
 * @artemis/bridge-telegram
 *
 * Telegram Bridge for ArtemisTower.
 * Integrates with Telegram using grammY.
 *
 * Features:
 * - Message handling (text, photos, videos, audio, documents, stickers)
 * - Reply threading
 * - Inline keyboards
 * - Private and group chat support
 * - Mention detection in groups
 * - Rate limiting
 * - Typing indicators
 * - Long polling and webhook support
 */

export const VERSION = "0.1.0";

// Types
export type {
  BridgeEvent,
  BridgeEventHandler,
  BridgeEventType,
  ConnectionState,
  InlineKeyboard,
  InlineKeyboardButton,
  ReplyKeyboard,
  ReplyKeyboardButton,
  SendMessageOptions,
  TelegramBridgeConfig,
  TelegramChatType,
  TelegramEntity,
  TelegramMessageType,
  TelegramRawMessage,
  TelegramUser,
} from "./types.js";

export {
  DEFAULT_TELEGRAM_CONFIG,
  extractTextContent,
  getBestPhotoSize,
  getMessageType,
  isGroupChat,
  isPrivateChat,
  mapToContentType,
  mentionsBot,
  messageToRaw,
} from "./types.js";

// Session Manager
export type {
  SessionManagerOptions,
  SessionStore,
  TelegramSession,
  TelegramSessionManager,
} from "./session.js";
export { createSessionManager } from "./session.js";

// Normalizer
export type { NormalizeOptions, TelegramOutboundMessage } from "./normalizer.js";
export {
  createMention,
  createMentionHTML,
  escapeHTML,
  escapeMarkdownV2,
  formatCodeBlock,
  normalizeInbound,
  normalizeOutbound,
  splitMessage,
} from "./normalizer.js";

// Client
export type { SendOptions, TelegramClient } from "./client.js";
export { createTelegramClient } from "./client.js";

// Bridge
export type { BridgeStatus, TelegramBridge, TelegramBridgeOptions } from "./bridge.js";
export { createTelegramBridge, startTelegramBridge } from "./bridge.js";
