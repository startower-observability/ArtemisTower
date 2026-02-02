/**
 * @artemis/bridge-telegram - Types
 *
 * Type definitions for Telegram Bridge.
 */

import type { ContentType } from "@artemis/core";
import type {
  Audio,
  Document,
  Message,
  PhotoSize,
  Sticker,
  Video,
  VideoNote,
  Voice,
} from "grammy/types";

// Telegram connection state
export type ConnectionState = "disconnected" | "connecting" | "connected" | "polling" | "error";

// Telegram chat types
export type TelegramChatType = "private" | "group" | "supergroup" | "channel";

// Telegram message types we handle
export type TelegramMessageType =
  | "text"
  | "photo"
  | "video"
  | "audio"
  | "voice"
  | "video_note"
  | "document"
  | "sticker"
  | "animation"
  | "location"
  | "contact"
  | "poll"
  | "unknown";

// Raw Telegram message wrapper
export interface TelegramRawMessage {
  messageId: number;
  chatId: number;
  chatType: TelegramChatType;
  chatTitle: string | null;
  from: TelegramUser | null;
  date: number;
  text: string | null;
  caption: string | null;
  photo: PhotoSize[] | null;
  document: Document | null;
  audio: Audio | null;
  video: Video | null;
  voice: Voice | null;
  videoNote: VideoNote | null;
  sticker: Sticker | null;
  replyToMessageId: number | null;
  forwardFrom: TelegramUser | null;
  entities: TelegramEntity[];
}

// Telegram user info
export interface TelegramUser {
  id: number;
  isBot: boolean;
  firstName: string;
  lastName: string | null;
  username: string | null;
  languageCode: string | null;
}

// Telegram message entity (mentions, hashtags, etc.)
export interface TelegramEntity {
  type: string;
  offset: number;
  length: number;
  url?: string;
  user?: TelegramUser;
}

// Bridge configuration
export interface TelegramBridgeConfig {
  // Bot token (required)
  token: string;

  // Polling vs Webhook
  useWebhook: boolean;
  webhookUrl?: string;
  webhookPort?: number;
  webhookSecretToken?: string;

  // Connection settings
  pollingTimeout: number;
  retryOnError: boolean;
  maxRetries: number;
  retryDelayMs: number;

  // Message handling
  ignoreBots: boolean;
  ignoreChannels: boolean;
  ignoreForwards: boolean;
  respondToPrivate: boolean;
  respondToGroups: boolean;
  respondToMentions: boolean;
  respondToReplies: boolean;

  // Bot username (for mention detection in groups)
  botUsername?: string;

  // Command prefix (e.g., "/" for /start, /help)
  commandPrefix: string;

  // Rate limiting
  messageRateLimitMs: number;

  // Typing indicator
  showTyping: boolean;

  // Message splitting
  maxMessageLength: number;

  // Parse mode for outgoing messages
  parseMode: "HTML" | "Markdown" | "MarkdownV2" | null;

  // Logging
  logLevel: "silent" | "error" | "warn" | "info" | "debug";
}

// Default configuration
export const DEFAULT_TELEGRAM_CONFIG: TelegramBridgeConfig = {
  token: "",
  useWebhook: false,
  pollingTimeout: 30,
  retryOnError: true,
  maxRetries: 5,
  retryDelayMs: 5000,
  ignoreBots: true,
  ignoreChannels: true,
  ignoreForwards: false,
  respondToPrivate: true,
  respondToGroups: true,
  respondToMentions: true,
  respondToReplies: true,
  commandPrefix: "/",
  messageRateLimitMs: 50, // Telegram allows ~30 msgs/sec
  showTyping: true,
  maxMessageLength: 4096,
  parseMode: null,
  logLevel: "info",
};

// Bridge events
export type BridgeEventType =
  | "connection_update"
  | "polling_started"
  | "polling_stopped"
  | "webhook_started"
  | "message_received"
  | "message_sent"
  | "command_received"
  | "callback_query"
  | "error";

export interface BridgeEvent {
  type: BridgeEventType;
  timestamp: number;
  data?: Record<string, unknown>;
}

export type BridgeEventHandler = (event: BridgeEvent) => void | Promise<void>;

// Message send options
export interface SendMessageOptions {
  replyToMessageId?: number;
  parseMode?: "HTML" | "Markdown" | "MarkdownV2";
  disableWebPagePreview?: boolean;
  disableNotification?: boolean;
  keyboard?: InlineKeyboard | ReplyKeyboard;
}

// Inline keyboard
export interface InlineKeyboard {
  inline_keyboard: InlineKeyboardButton[][];
}

export interface InlineKeyboardButton {
  text: string;
  url?: string;
  callbackData?: string;
}

// Reply keyboard
export interface ReplyKeyboard {
  keyboard: ReplyKeyboardButton[][];
  resizeKeyboard?: boolean;
  oneTimeKeyboard?: boolean;
}

export interface ReplyKeyboardButton {
  text: string;
  requestContact?: boolean;
  requestLocation?: boolean;
}

// Helper to convert grammy Message to raw format
export function messageToRaw(msg: Message): TelegramRawMessage {
  return {
    messageId: msg.message_id,
    chatId: msg.chat.id,
    chatType: msg.chat.type as TelegramChatType,
    chatTitle: "title" in msg.chat ? (msg.chat.title ?? null) : null,
    from: msg.from
      ? {
          id: msg.from.id,
          isBot: msg.from.is_bot,
          firstName: msg.from.first_name,
          lastName: msg.from.last_name ?? null,
          username: msg.from.username ?? null,
          languageCode: msg.from.language_code ?? null,
        }
      : null,
    date: msg.date,
    text: msg.text ?? null,
    caption: msg.caption ?? null,
    photo: msg.photo ?? null,
    document: msg.document ?? null,
    audio: msg.audio ?? null,
    video: msg.video ?? null,
    voice: msg.voice ?? null,
    videoNote: msg.video_note ?? null,
    sticker: msg.sticker ?? null,
    replyToMessageId: msg.reply_to_message?.message_id ?? null,
    forwardFrom:
      msg.forward_origin && "sender_user" in msg.forward_origin
        ? {
            id: msg.forward_origin.sender_user.id,
            isBot: msg.forward_origin.sender_user.is_bot,
            firstName: msg.forward_origin.sender_user.first_name,
            lastName: msg.forward_origin.sender_user.last_name ?? null,
            username: msg.forward_origin.sender_user.username ?? null,
            languageCode: msg.forward_origin.sender_user.language_code ?? null,
          }
        : null,
    entities: (msg.entities ?? []).map((e) => {
      const entity: TelegramEntity = {
        type: e.type,
        offset: e.offset,
        length: e.length,
      };
      if ("url" in e && e.url) {
        entity.url = e.url;
      }
      if ("user" in e && e.user) {
        entity.user = {
          id: e.user.id,
          isBot: e.user.is_bot,
          firstName: e.user.first_name,
          lastName: e.user.last_name ?? null,
          username: e.user.username ?? null,
          languageCode: e.user.language_code ?? null,
        };
      }
      return entity;
    }),
  };
}

// Helper to determine message type
export function getMessageType(msg: TelegramRawMessage): TelegramMessageType {
  if (msg.photo && msg.photo.length > 0) return "photo";
  if (msg.video) return "video";
  if (msg.audio) return "audio";
  if (msg.voice) return "voice";
  if (msg.videoNote) return "video_note";
  if (msg.document) return "document";
  if (msg.sticker) return "sticker";
  if (msg.text) return "text";

  return "unknown";
}

// Helper to extract text content
export function extractTextContent(msg: TelegramRawMessage): string | null {
  return msg.text ?? msg.caption ?? null;
}

// Map Telegram message type to NMF content type
export function mapToContentType(telegramType: TelegramMessageType): ContentType {
  switch (telegramType) {
    case "text":
      return "text";
    case "photo":
    case "sticker":
      return "image";
    case "video":
    case "video_note":
    case "animation":
      return "video";
    case "audio":
    case "voice":
      return "audio";
    case "document":
      return "file";
    default:
      return "text";
  }
}

// Check if chat is private
export function isPrivateChat(chatType: TelegramChatType): boolean {
  return chatType === "private";
}

// Check if chat is a group
export function isGroupChat(chatType: TelegramChatType): boolean {
  return chatType === "group" || chatType === "supergroup";
}

// Check if message mentions the bot
export function mentionsBot(msg: TelegramRawMessage, botUsername: string): boolean {
  if (!botUsername) return false;

  const lowerUsername = botUsername.toLowerCase();

  // Check text mentions
  for (const entity of msg.entities) {
    if (entity.type === "mention") {
      const text = msg.text ?? "";
      const mention = text.slice(entity.offset, entity.offset + entity.length);
      if (mention.toLowerCase() === `@${lowerUsername}`) {
        return true;
      }
    }
  }

  // Check if text contains @username
  const text = msg.text ?? msg.caption ?? "";
  return text.toLowerCase().includes(`@${lowerUsername}`);
}

// Get best photo size (largest)
export function getBestPhotoSize(photos: PhotoSize[]): PhotoSize | null {
  if (!photos || photos.length === 0) return null;

  return photos.reduce((best, current) => {
    const bestSize = (best.width ?? 0) * (best.height ?? 0);
    const currentSize = (current.width ?? 0) * (current.height ?? 0);
    return currentSize > bestSize ? current : best;
  });
}
