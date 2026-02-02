/**
 * @artemis/bridge-telegram - Message Normalizer
 *
 * Converts Telegram messages to/from NormalizedMessage format (NMF).
 */

import { randomUUID } from "node:crypto";
import type { MessageContent, NormalizedMessage } from "@artemis/core";
import type { TelegramSession } from "./session.js";
import {
  type TelegramRawMessage,
  extractTextContent,
  getBestPhotoSize,
  getMessageType,
  mapToContentType,
} from "./types.js";

export interface NormalizeOptions {
  session: TelegramSession;
  botId?: number;
  botUsername?: string;
}

/**
 * Normalize a Telegram message to NMF
 */
export function normalizeInbound(
  msg: TelegramRawMessage,
  options: NormalizeOptions
): NormalizedMessage {
  const msgType = getMessageType(msg);
  const contentType = mapToContentType(msgType);
  const textContent = extractTextContent(msg);

  // Build content based on message type
  const content: MessageContent = {
    type: contentType,
  };

  if (textContent) {
    content.text = textContent;
  }

  // Handle photo
  if (msg.photo && msg.photo.length > 0) {
    const bestPhoto = getBestPhotoSize(msg.photo);
    if (bestPhoto) {
      // Note: file_id needs to be resolved via bot.getFile() to get actual URL
      content.mediaUrl = `telegram:file:${bestPhoto.file_id}`;
      content.mimeType = "image/jpeg";
    }
  }

  // Handle document
  if (msg.document) {
    content.mediaUrl = `telegram:file:${msg.document.file_id}`;
    content.mimeType = msg.document.mime_type ?? "application/octet-stream";
    content.fileName = msg.document.file_name ?? "document";
  }

  // Handle audio
  if (msg.audio) {
    content.mediaUrl = `telegram:file:${msg.audio.file_id}`;
    content.mimeType = msg.audio.mime_type ?? "audio/mpeg";
    content.fileName = msg.audio.file_name ?? "audio.mp3";
  }

  // Handle video
  if (msg.video) {
    content.mediaUrl = `telegram:file:${msg.video.file_id}`;
    content.mimeType = msg.video.mime_type ?? "video/mp4";
    content.fileName = msg.video.file_name ?? "video.mp4";
  }

  // Handle voice
  if (msg.voice) {
    content.mediaUrl = `telegram:file:${msg.voice.file_id}`;
    content.mimeType = msg.voice.mime_type ?? "audio/ogg";
  }

  // Handle video note
  if (msg.videoNote) {
    content.mediaUrl = `telegram:file:${msg.videoNote.file_id}`;
    content.mimeType = "video/mp4";
  }

  // Handle sticker
  if (msg.sticker) {
    content.mediaUrl = `telegram:file:${msg.sticker.file_id}`;
    content.mimeType = msg.sticker.is_animated ? "application/x-tgsticker" : "image/webp";
  }

  const normalized: NormalizedMessage = {
    id: randomUUID(),
    timestamp: msg.date * 1000, // Telegram uses seconds, we use milliseconds
    channel: "telegram",
    direction: "inbound",
    session: {
      channelUserId: String(msg.from?.id ?? msg.chatId),
      sessionId: options.session.sessionId,
      // Only include channelAccountId if botId is defined (exactOptionalPropertyTypes)
      ...(options.botId ? { channelAccountId: String(options.botId) } : {}),
    },
    content,
    metadata: {
      telegramMessageId: msg.messageId,
      telegramChatId: msg.chatId,
      telegramChatType: msg.chatType,
      telegramChatTitle: msg.chatTitle,
      telegramFrom: msg.from
        ? {
            id: msg.from.id,
            firstName: msg.from.firstName,
            lastName: msg.from.lastName,
            username: msg.from.username,
            isBot: msg.from.isBot,
          }
        : null,
      isReply: msg.replyToMessageId !== null,
      replyTo: msg.replyToMessageId,
      isForward: msg.forwardFrom !== null,
      entities: msg.entities,
    },
  };

  return normalized;
}

/**
 * Convert NMF to Telegram message format for sending
 */
export interface TelegramOutboundMessage {
  text: string;
  parseMode?: "HTML" | "Markdown" | "MarkdownV2";
  replyToMessageId?: number;
  disableWebPagePreview?: boolean;
}

/**
 * Convert NMF to Telegram outbound message
 */
export function normalizeOutbound(msg: NormalizedMessage): TelegramOutboundMessage {
  const result: TelegramOutboundMessage = {
    text: "",
  };

  // Handle text content
  if (msg.content.text) {
    result.text = msg.content.text;
  }

  // Handle media URLs (append as link if not a telegram file)
  if (msg.content.mediaUrl && !msg.content.mediaUrl.startsWith("telegram:file:")) {
    result.text += msg.content.text ? `\n\n${msg.content.mediaUrl}` : msg.content.mediaUrl;
  }

  // Handle reply
  const replyTo = msg.metadata.telegramMessageId as number | undefined;
  if (replyTo) {
    result.replyToMessageId = replyTo;
  }

  // Handle parse mode from metadata
  const parseMode = msg.metadata.parseMode as "HTML" | "Markdown" | "MarkdownV2" | undefined;
  if (parseMode) {
    result.parseMode = parseMode;
  }

  return result;
}

/**
 * Split long messages for Telegram (max 4096 chars)
 */
export function splitMessage(content: string, maxLength = 4096): string[] {
  if (content.length <= maxLength) {
    return [content];
  }

  const chunks: string[] = [];
  let remaining = content;

  while (remaining.length > 0) {
    if (remaining.length <= maxLength) {
      chunks.push(remaining);
      break;
    }

    // Try to split at a newline
    let splitIndex = remaining.lastIndexOf("\n", maxLength);

    // If no newline, try to split at a space
    if (splitIndex === -1 || splitIndex < maxLength / 2) {
      splitIndex = remaining.lastIndexOf(" ", maxLength);
    }

    // If no space, just split at max length
    if (splitIndex === -1 || splitIndex < maxLength / 2) {
      splitIndex = maxLength;
    }

    chunks.push(remaining.slice(0, splitIndex));
    remaining = remaining.slice(splitIndex).trimStart();
  }

  return chunks;
}

/**
 * Escape Telegram MarkdownV2 special characters
 */
export function escapeMarkdownV2(text: string): string {
  return text.replace(/([_*\[\]()~`>#+\-=|{}.!\\])/g, "\\$1");
}

/**
 * Escape Telegram HTML special characters
 */
export function escapeHTML(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/**
 * Format code block for Telegram
 */
export function formatCodeBlock(code: string, language = ""): string {
  return `\`\`\`${language}\n${code}\n\`\`\``;
}

/**
 * Create a Telegram user mention (MarkdownV2)
 */
export function createMention(userId: number, displayName: string): string {
  return `[${escapeMarkdownV2(displayName)}](tg://user?id=${userId})`;
}

/**
 * Create a Telegram user mention (HTML)
 */
export function createMentionHTML(userId: number, displayName: string): string {
  return `<a href="tg://user?id=${userId}">${escapeHTML(displayName)}</a>`;
}
