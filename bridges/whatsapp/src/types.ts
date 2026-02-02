/**
 * @artemis/bridge-whatsapp - Types
 *
 * Type definitions for WhatsApp Bridge.
 */

import type { ContentType } from "@artemis/core";

// WhatsApp connection state
export type ConnectionState =
  | "disconnected"
  | "connecting"
  | "connected"
  | "qr_pending"
  | "logged_out";

// WhatsApp message types from Baileys
export type WhatsAppMessageType =
  | "text"
  | "image"
  | "video"
  | "audio"
  | "document"
  | "sticker"
  | "location"
  | "contact"
  | "reaction"
  | "poll"
  | "unknown";

// Raw WhatsApp message (simplified from Baileys)
export interface WhatsAppRawMessage {
  key: {
    remoteJid: string;
    fromMe: boolean;
    id: string;
    participant?: string; // For group messages
  };
  message?: {
    conversation?: string;
    extendedTextMessage?: {
      text: string;
      contextInfo?: {
        quotedMessage?: unknown;
        mentionedJid?: string[];
      };
    };
    imageMessage?: {
      url?: string;
      mimetype?: string;
      caption?: string;
      jpegThumbnail?: Uint8Array;
    };
    videoMessage?: {
      url?: string;
      mimetype?: string;
      caption?: string;
    };
    audioMessage?: {
      url?: string;
      mimetype?: string;
      ptt?: boolean; // Push to talk (voice note)
    };
    documentMessage?: {
      url?: string;
      mimetype?: string;
      fileName?: string;
      caption?: string;
    };
    stickerMessage?: {
      url?: string;
      mimetype?: string;
    };
    locationMessage?: {
      degreesLatitude?: number;
      degreesLongitude?: number;
      name?: string;
      address?: string;
    };
    reactionMessage?: {
      key: { id: string };
      text: string;
    };
  };
  messageTimestamp?: number | Long;
  pushName?: string; // Sender's name
  status?: number;
}

// Long type for timestamps (from protobuf)
interface Long {
  low: number;
  high: number;
  unsigned: boolean;
  toNumber(): number;
}

// Bridge configuration
export interface WhatsAppBridgeConfig {
  // Session storage
  sessionDir: string;
  sessionId: string;

  // Connection settings
  printQRInTerminal: boolean;
  connectTimeoutMs: number;
  retryOnDisconnect: boolean;
  maxRetries: number;
  retryDelayMs: number;

  // Message handling
  ignoreOwnMessages: boolean;
  ignoreGroups: boolean;
  ignoreBroadcasts: boolean;
  ignoreStatus: boolean;

  // Rate limiting
  messageRateLimitMs: number; // Minimum delay between outgoing messages

  // Logging
  logLevel: "silent" | "error" | "warn" | "info" | "debug";
}

// Default configuration
export const DEFAULT_WHATSAPP_CONFIG: WhatsAppBridgeConfig = {
  sessionDir: "./data/whatsapp",
  sessionId: "artemis-wa",
  printQRInTerminal: true,
  connectTimeoutMs: 60000,
  retryOnDisconnect: true,
  maxRetries: 5,
  retryDelayMs: 5000,
  ignoreOwnMessages: true,
  ignoreGroups: false,
  ignoreBroadcasts: true,
  ignoreStatus: true,
  messageRateLimitMs: 1000,
  logLevel: "info",
};

// Bridge events
export type BridgeEventType =
  | "connection_update"
  | "qr_received"
  | "credentials_updated"
  | "message_received"
  | "message_sent"
  | "message_status"
  | "error";

export interface BridgeEvent {
  type: BridgeEventType;
  timestamp: number;
  data?: Record<string, unknown>;
}

export type BridgeEventHandler = (event: BridgeEvent) => void | Promise<void>;

// Message send options
export interface SendMessageOptions {
  quoted?: WhatsAppRawMessage;
  mentions?: string[];
}

// Helper to convert WhatsApp JID to user ID
export function jidToUserId(jid: string): string {
  // Remove @s.whatsapp.net or @g.us suffix
  return jid.replace(/@s\.whatsapp\.net$/, "").replace(/@g\.us$/, "");
}

// Helper to convert user ID to WhatsApp JID
export function userIdToJid(userId: string, isGroup = false): string {
  if (userId.includes("@")) return userId; // Already a JID
  return isGroup ? `${userId}@g.us` : `${userId}@s.whatsapp.net`;
}

// Helper to determine message type
export function getMessageType(msg: WhatsAppRawMessage): WhatsAppMessageType {
  if (!msg.message) return "unknown";

  if (msg.message.conversation || msg.message.extendedTextMessage) return "text";
  if (msg.message.imageMessage) return "image";
  if (msg.message.videoMessage) return "video";
  if (msg.message.audioMessage) return "audio";
  if (msg.message.documentMessage) return "document";
  if (msg.message.stickerMessage) return "sticker";
  if (msg.message.locationMessage) return "location";
  if (msg.message.reactionMessage) return "reaction";

  return "unknown";
}

// Helper to extract text content
export function extractTextContent(msg: WhatsAppRawMessage): string | undefined {
  if (!msg.message) return undefined;

  if (msg.message.conversation) return msg.message.conversation;
  if (msg.message.extendedTextMessage?.text) return msg.message.extendedTextMessage.text;
  if (msg.message.imageMessage?.caption) return msg.message.imageMessage.caption;
  if (msg.message.videoMessage?.caption) return msg.message.videoMessage.caption;
  if (msg.message.documentMessage?.caption) return msg.message.documentMessage.caption;

  return undefined;
}

// Map WhatsApp message type to NMF content type
export function mapToContentType(waType: WhatsAppMessageType): ContentType {
  switch (waType) {
    case "text":
      return "text";
    case "image":
    case "sticker":
      return "image";
    case "video":
      return "video";
    case "audio":
      return "audio";
    case "document":
      return "file";
    default:
      return "text";
  }
}
