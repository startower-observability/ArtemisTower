/**
 * Message types and schemas for the bus
 */

import { z } from "zod";

export const BusMessageTypeSchema = z.enum([
  "message", // User message (NMF)
  "command", // Control command
  "response", // Response to a command
  "event", // System event
  "heartbeat", // Keep-alive
  "error", // Error notification
]);

export type BusMessageType = z.infer<typeof BusMessageTypeSchema>;

export const BusMessageSchema = z.object({
  id: z.string().uuid(),
  type: BusMessageTypeSchema,
  source: z.string().min(1),
  target: z.string().optional(),
  replyTo: z.string().uuid().optional(),
  payload: z.unknown(),
  timestamp: z.number().int().positive(),
});

export type BusMessage = z.infer<typeof BusMessageSchema>;

export type MessageHandler = (message: BusMessage) => Promise<void>;

export interface PendingRequest {
  resolve: (message: BusMessage) => void;
  reject: (error: Error) => void;
  timeout: ReturnType<typeof setTimeout>;
}

/**
 * Create a new bus message
 */
export function createMessage(
  type: BusMessageType,
  source: string,
  payload: unknown,
  options?: { target?: string; replyTo?: string }
): BusMessage {
  return {
    id: crypto.randomUUID(),
    type,
    source,
    target: options?.target,
    replyTo: options?.replyTo,
    payload,
    timestamp: Date.now(),
  };
}

/**
 * Serialize a message for transmission
 */
export function serializeMessage(message: BusMessage): string {
  return `${JSON.stringify(message)}\n`;
}

/**
 * Deserialize a message from transmission
 */
export function deserializeMessage(data: string): BusMessage {
  const parsed = JSON.parse(data.trim());
  return BusMessageSchema.parse(parsed);
}
