/**
 * Zod schemas for runtime validation
 */

import { z } from "zod";

// Channel enum
export const ChannelSchema = z.enum(["whatsapp", "discord", "telegram", "cli"]);

// Message direction
export const MessageDirectionSchema = z.enum(["inbound", "outbound"]);

// Content type
export const ContentTypeSchema = z.enum(["text", "image", "audio", "video", "file"]);

// Message content
export const MessageContentSchema = z.object({
  type: ContentTypeSchema,
  text: z.string().optional(),
  mediaUrl: z.string().url().optional(),
  mimeType: z.string().optional(),
  fileName: z.string().optional(),
});

// Session info
export const SessionInfoSchema = z.object({
  channelUserId: z.string().min(1),
  sessionId: z.string().uuid(),
  channelAccountId: z.string().optional(),
});

// Normalized Message Format
export const NormalizedMessageSchema = z.object({
  id: z.string().uuid(),
  timestamp: z.number().int().positive(),
  channel: ChannelSchema,
  direction: MessageDirectionSchema,
  session: SessionInfoSchema,
  content: MessageContentSchema,
  metadata: z.record(z.unknown()),
  signature: z.string().optional(),
});

// Audit Event
export const AuditEventSchema = z.object({
  id: z.string().uuid(),
  timestamp: z.number().int().positive(),
  type: z.string().min(1),
  actor: z.string().min(1),
  payload: z.unknown(),
  previousHash: z.string(),
  hash: z.string(),
});

// LLM Provider
export const LLMProviderSchema = z.enum(["openai", "anthropic", "google", "antigravity"]);

// LLM Message
export const LLMMessageSchema = z.object({
  role: z.enum(["system", "user", "assistant", "tool"]),
  content: z.string(),
  name: z.string().optional(),
  toolCallId: z.string().optional(),
});

// Tool Definition
export const ToolDefinitionSchema = z.object({
  name: z.string().min(1),
  description: z.string(),
  parameters: z.record(z.unknown()),
  source: z.enum(["builtin", "skill", "mcp", "plugin"]),
  version: z.string(),
  category: z.enum(["essential", "optional"]).optional(),
  fallbackMessage: z.string().optional(),
  degradedBehavior: z.enum(["skip", "error", "fallback"]).optional(),
});

// Tool Result
export const ToolResultSchema = z.object({
  success: z.boolean(),
  result: z.unknown().optional(),
  output: z.unknown().optional(),
  error: z.string().optional(),
  skipped: z.boolean().optional(),
  degraded: z.boolean().optional(),
});

// Agent Config
export const AgentConfigSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  defaultModel: z.string().min(1),
  systemPrompt: z.string().optional(),
});

// Provider Config
export const ProviderConfigSchema = z.object({
  id: LLMProviderSchema,
  enabled: z.boolean(),
  profileId: z.string().optional(),
});

// Channel Config
export const ChannelConfigSchema = z.object({
  id: ChannelSchema,
  enabled: z.boolean(),
  settings: z.record(z.unknown()),
});

// Main Config
export const ArtemisConfigSchema = z.object({
  version: z.string(),
  dataDir: z.string(),
  agents: z.array(AgentConfigSchema),
  providers: z.array(ProviderConfigSchema),
  channels: z.array(ChannelConfigSchema),
});

// Export types inferred from schemas
export type ChannelSchemaType = z.infer<typeof ChannelSchema>;
export type NormalizedMessageSchemaType = z.infer<typeof NormalizedMessageSchema>;
export type AuditEventSchemaType = z.infer<typeof AuditEventSchema>;
export type ArtemisConfigSchemaType = z.infer<typeof ArtemisConfigSchema>;
