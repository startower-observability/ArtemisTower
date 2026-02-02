/**
 * @artemis/bridge-whatsapp - Message Normalizer
 *
 * Converts WhatsApp messages to/from Normalized Message Format (NMF).
 */

import { randomUUID } from "node:crypto";
import type { MessageContent, NormalizedMessage, SessionInfo } from "@artemis/core";
import type { WhatsAppRawMessage } from "./types.js";
import { extractTextContent, getMessageType, jidToUserId, mapToContentType } from "./types.js";

export interface MessageNormalizer {
  /**
   * Convert WhatsApp message to NMF
   */
  toNormalized(raw: WhatsAppRawMessage, sessionId: string): NormalizedMessage | null;

  /**
   * Convert NMF to WhatsApp message format
   */
  fromNormalized(nmf: NormalizedMessage): { jid: string; content: unknown };

  /**
   * Extract media URL from message (requires downloading)
   */
  getMediaInfo(raw: WhatsAppRawMessage): MediaInfo | null;
}

export interface MediaInfo {
  type: "image" | "video" | "audio" | "document" | "sticker";
  url?: string;
  mimetype?: string;
  fileName?: string;
  caption?: string;
}

/**
 * Create a message normalizer instance
 */
export function createMessageNormalizer(): MessageNormalizer {
  return {
    toNormalized(raw: WhatsAppRawMessage, sessionId: string): NormalizedMessage | null {
      // Skip messages without content
      if (!raw.message || !raw.key) {
        return null;
      }

      const msgType = getMessageType(raw);

      // Skip unsupported message types
      if (msgType === "unknown" || msgType === "reaction" || msgType === "poll") {
        return null;
      }

      // Extract JID components
      const remoteJid = raw.key.remoteJid ?? "";
      const isGroup = remoteJid.endsWith("@g.us");
      const senderId = raw.key.fromMe
        ? "self"
        : isGroup && raw.key.participant
          ? jidToUserId(raw.key.participant)
          : jidToUserId(remoteJid);

      // Build session info
      const session: SessionInfo = {
        channelUserId: senderId,
        sessionId,
        channelAccountId: jidToUserId(remoteJid),
      };

      // Build content
      const textContent = extractTextContent(raw);
      const contentType = mapToContentType(msgType);

      const content: MessageContent = {
        type: contentType,
      };

      if (textContent) {
        content.text = textContent;
      }

      // Add media info if present
      const mediaInfo = this.getMediaInfo(raw);
      if (mediaInfo) {
        if (mediaInfo.url) {
          content.mediaUrl = mediaInfo.url;
        }
        if (mediaInfo.mimetype) {
          content.mimeType = mediaInfo.mimetype;
        }
        if (mediaInfo.fileName) {
          content.fileName = mediaInfo.fileName;
        }
      }

      // Parse timestamp
      let timestamp: number;
      if (typeof raw.messageTimestamp === "number") {
        timestamp = raw.messageTimestamp * 1000; // Convert to ms
      } else if (raw.messageTimestamp && typeof raw.messageTimestamp === "object") {
        timestamp = raw.messageTimestamp.toNumber() * 1000;
      } else {
        timestamp = Date.now();
      }

      // Build metadata
      const metadata: Record<string, unknown> = {
        waMessageId: raw.key.id,
        waRemoteJid: remoteJid,
        isGroup,
        pushName: raw.pushName,
        fromMe: raw.key.fromMe,
      };

      if (isGroup && raw.key.participant) {
        metadata.participant = raw.key.participant;
      }

      // Build normalized message
      const normalized: NormalizedMessage = {
        id: randomUUID(),
        timestamp,
        channel: "whatsapp",
        direction: raw.key.fromMe ? "outbound" : "inbound",
        session,
        content,
        metadata,
      };

      return normalized;
    },

    fromNormalized(nmf: NormalizedMessage): { jid: string; content: unknown } {
      // Get target JID
      const jid =
        (nmf.metadata.waRemoteJid as string) ?? `${nmf.session.channelAccountId}@s.whatsapp.net`;

      // Build WhatsApp message content based on NMF content type
      let content: unknown;

      switch (nmf.content.type) {
        case "text":
          content = { text: nmf.content.text ?? "" };
          break;

        case "image":
          if (nmf.content.mediaUrl) {
            content = {
              image: { url: nmf.content.mediaUrl },
              caption: nmf.content.text,
            };
          } else {
            content = { text: nmf.content.text ?? "[Image]" };
          }
          break;

        case "video":
          if (nmf.content.mediaUrl) {
            content = {
              video: { url: nmf.content.mediaUrl },
              caption: nmf.content.text,
            };
          } else {
            content = { text: nmf.content.text ?? "[Video]" };
          }
          break;

        case "audio":
          if (nmf.content.mediaUrl) {
            content = {
              audio: { url: nmf.content.mediaUrl },
              ptt: true, // Send as voice note
            };
          } else {
            content = { text: "[Audio]" };
          }
          break;

        case "file":
          if (nmf.content.mediaUrl) {
            content = {
              document: { url: nmf.content.mediaUrl },
              mimetype: nmf.content.mimeType ?? "application/octet-stream",
              fileName: nmf.content.fileName ?? "file",
            };
          } else {
            content = { text: nmf.content.text ?? "[File]" };
          }
          break;

        default:
          content = { text: nmf.content.text ?? "" };
      }

      return { jid, content };
    },

    getMediaInfo(raw: WhatsAppRawMessage): MediaInfo | null {
      if (!raw.message) return null;

      if (raw.message.imageMessage) {
        const info: MediaInfo = { type: "image" };
        if (raw.message.imageMessage.url) info.url = raw.message.imageMessage.url;
        if (raw.message.imageMessage.mimetype) info.mimetype = raw.message.imageMessage.mimetype;
        if (raw.message.imageMessage.caption) info.caption = raw.message.imageMessage.caption;
        return info;
      }

      if (raw.message.videoMessage) {
        const info: MediaInfo = { type: "video" };
        if (raw.message.videoMessage.url) info.url = raw.message.videoMessage.url;
        if (raw.message.videoMessage.mimetype) info.mimetype = raw.message.videoMessage.mimetype;
        if (raw.message.videoMessage.caption) info.caption = raw.message.videoMessage.caption;
        return info;
      }

      if (raw.message.audioMessage) {
        const info: MediaInfo = { type: "audio" };
        if (raw.message.audioMessage.url) info.url = raw.message.audioMessage.url;
        if (raw.message.audioMessage.mimetype) info.mimetype = raw.message.audioMessage.mimetype;
        return info;
      }

      if (raw.message.documentMessage) {
        const info: MediaInfo = { type: "document" };
        if (raw.message.documentMessage.url) info.url = raw.message.documentMessage.url;
        if (raw.message.documentMessage.mimetype)
          info.mimetype = raw.message.documentMessage.mimetype;
        if (raw.message.documentMessage.fileName)
          info.fileName = raw.message.documentMessage.fileName;
        if (raw.message.documentMessage.caption) info.caption = raw.message.documentMessage.caption;
        return info;
      }

      if (raw.message.stickerMessage) {
        const info: MediaInfo = { type: "sticker" };
        if (raw.message.stickerMessage.url) info.url = raw.message.stickerMessage.url;
        if (raw.message.stickerMessage.mimetype)
          info.mimetype = raw.message.stickerMessage.mimetype;
        return info;
      }

      return null;
    },
  };
}
