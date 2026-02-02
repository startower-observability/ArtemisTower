/**
 * Core type definitions for ArtemisTower
 */

// Result type for error handling without exceptions
export type Result<T, E = Error> = { ok: true; value: T } | { ok: false; error: E };

// Normalized Message Format (NMF)
export type Channel = "whatsapp" | "discord" | "telegram" | "cli";
export type MessageDirection = "inbound" | "outbound";
export type ContentType = "text" | "image" | "audio" | "video" | "file";

export interface MessageContent {
  type: ContentType;
  text?: string;
  mediaUrl?: string;
  mimeType?: string;
  fileName?: string;
}

export interface SessionInfo {
  channelUserId: string;
  sessionId: string;
  channelAccountId?: string;
}

export interface NormalizedMessage {
  id: string;
  timestamp: number;
  channel: Channel;
  direction: MessageDirection;
  session: SessionInfo;
  content: MessageContent;
  metadata: Record<string, unknown>;
  signature?: string;
}

// Event types for the Event Store
export interface AuditEvent {
  id: string;
  timestamp: number;
  type: string;
  actor: string;
  payload: unknown;
  previousHash: string;
  hash: string;
}

// LLM Provider types
export type LLMProvider = "openai" | "anthropic" | "google" | "antigravity";

export interface LLMMessage {
  role: "system" | "user" | "assistant" | "tool";
  content: string;
  name?: string;
  toolCallId?: string;
}

// Tool types
export interface ToolDefinition {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
  source: "builtin" | "skill" | "mcp" | "plugin";
  version: string;
  category?: "essential" | "optional";
  fallbackMessage?: string;
  degradedBehavior?: "skip" | "error" | "fallback";
}

export interface ToolResult {
  success: boolean;
  result?: unknown;
  output?: unknown;
  error?: string;
  skipped?: boolean;
  degraded?: boolean;
}

// Configuration types
export interface ArtemisConfig {
  version: string;
  dataDir: string;
  agents: AgentConfig[];
  providers: ProviderConfig[];
  channels: ChannelConfig[];
}

export interface AgentConfig {
  id: string;
  name: string;
  defaultModel: string;
  systemPrompt?: string;
}

export interface ProviderConfig {
  id: LLMProvider;
  enabled: boolean;
  profileId?: string;
}

export interface ChannelConfig {
  id: Channel;
  enabled: boolean;
  settings: Record<string, unknown>;
}
