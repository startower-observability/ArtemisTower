/**
 * @artemis/bridge-discord - Message Normalizer
 *
 * Converts Discord messages to/from NormalizedMessage format (NMF).
 */

import { randomUUID } from "node:crypto";
import type { MessageContent, NormalizedMessage } from "@artemis/core";
import type { DiscordSession } from "./session.js";
import {
  type DiscordRawMessage,
  extractTextContent,
  getMessageType,
  mapToContentType,
} from "./types.js";

export interface NormalizeOptions {
  session: DiscordSession;
  botId?: string;
}

/**
 * Normalize a Discord message to NMF
 */
export function normalizeInbound(
  msg: DiscordRawMessage,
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

  // Handle attachments
  if (msg.attachments.length > 0) {
    const firstAttachment = msg.attachments[0];
    if (firstAttachment) {
      content.mediaUrl = firstAttachment.url;
      if (firstAttachment.contentType) {
        content.mimeType = firstAttachment.contentType;
      }
      if (firstAttachment.name) {
        content.fileName = firstAttachment.name;
      }
    }
  }

  // Handle stickers (treat as image)
  if (msg.stickers.length > 0 && !content.mediaUrl) {
    const firstSticker = msg.stickers[0];
    if (firstSticker) {
      content.mediaUrl = firstSticker.url;
      content.mimeType = "image/png";
    }
  }

  const normalized: NormalizedMessage = {
    id: randomUUID(),
    timestamp: msg.timestamp.getTime(),
    channel: "discord",
    direction: "inbound",
    session: {
      channelUserId: msg.author.id,
      sessionId: options.session.sessionId,
      // Only include channelAccountId if botId is defined (exactOptionalPropertyTypes)
      ...(options.botId ? { channelAccountId: options.botId } : {}),
    },
    content,
    metadata: {
      discordMessageId: msg.id,
      discordChannelId: msg.channelId,
      discordGuildId: msg.guildId,
      discordAuthor: {
        username: msg.author.username,
        discriminator: msg.author.discriminator,
        globalName: msg.author.globalName,
        bot: msg.author.bot,
      },
      discordChannelType: msg.channelType,
      hasEmbeds: msg.embeds.length > 0,
      hasAttachments: msg.attachments.length > 0,
      hasStickers: msg.stickers.length > 0,
      isReply: msg.reference !== null,
      replyTo: msg.reference?.messageId ?? null,
      mentions: msg.mentions.map((m) => m.id),
    },
  };

  return normalized;
}

/**
 * Convert NMF to Discord message format for sending
 */
export interface DiscordOutboundMessage {
  content: string;
  embeds?: DiscordOutboundEmbed[];
  files?: DiscordOutboundFile[];
  reply?: {
    messageId: string;
  };
}

export interface DiscordOutboundEmbed {
  title?: string;
  description?: string;
  color?: number;
  fields?: { name: string; value: string; inline?: boolean }[];
  footer?: { text: string };
  thumbnail?: { url: string };
  image?: { url: string };
}

export interface DiscordOutboundFile {
  name: string;
  attachment: Buffer | string;
  description?: string;
}

/**
 * Convert NMF to Discord outbound message
 */
export function normalizeOutbound(msg: NormalizedMessage): DiscordOutboundMessage {
  const result: DiscordOutboundMessage = {
    content: "",
  };

  // Handle text content
  if (msg.content.text) {
    result.content = msg.content.text;
  }

  // Handle media URLs
  if (msg.content.mediaUrl) {
    // For images, Discord can display them inline via URL
    if (msg.content.type === "image" && !msg.content.text) {
      result.content = msg.content.mediaUrl;
    } else {
      // Add as file attachment or link
      result.content += msg.content.text ? `\n${msg.content.mediaUrl}` : msg.content.mediaUrl;
    }
  }

  // Handle reply
  const inReplyTo = msg.metadata.inReplyTo as string | undefined;
  const discordMsgId = msg.metadata.discordMessageId as string | undefined;
  const replyId = inReplyTo ?? discordMsgId;

  if (replyId) {
    result.reply = { messageId: replyId };
  }

  // Handle embeds from metadata
  const embedData = msg.metadata.embed as DiscordOutboundEmbed | undefined;
  if (embedData) {
    result.embeds = [embedData];
  }

  return result;
}

/**
 * Split long messages for Discord (max 2000 chars)
 */
export function splitMessage(content: string, maxLength = 2000): string[] {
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
 * Format code blocks for Discord
 */
export function formatCodeBlock(code: string, language = ""): string {
  return `\`\`\`${language}\n${code}\n\`\`\``;
}

/**
 * Escape Discord markdown
 */
export function escapeMarkdown(text: string): string {
  return text.replace(/([*_~`|\\])/g, "\\$1");
}

/**
 * Create a Discord mention
 */
export function createMention(userId: string): string {
  return `<@${userId}>`;
}

/**
 * Create a Discord channel mention
 */
export function createChannelMention(channelId: string): string {
  return `<#${channelId}>`;
}

/**
 * Create a Discord role mention
 */
export function createRoleMention(roleId: string): string {
  return `<@&${roleId}>`;
}
