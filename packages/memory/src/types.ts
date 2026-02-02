/**
 * Memory system types and schemas
 */

import type { LLMMessage } from "@artemis/core";
import { z } from "zod";

// Memory entry with importance scoring
export const MemoryEntrySchema = z.object({
  id: z.string().uuid(),
  role: z.enum(["system", "user", "assistant", "tool"]),
  content: z.string(),
  name: z.string().optional(),
  toolCallId: z.string().optional(),
  timestamp: z.number().int().positive(),
  importance: z.number().min(0).max(1),
  tokenCount: z.number().int().nonnegative(),
});

export type MemoryEntry = z.infer<typeof MemoryEntrySchema>;

// Entity for knowledge graph
export const EntitySchema = z.object({
  id: z.string().uuid(),
  type: z.string().min(1),
  name: z.string().min(1),
  properties: z.record(z.string(), z.unknown()),
  embedding: z.array(z.number()).optional(),
  createdAt: z.number().int().positive(),
  updatedAt: z.number().int().positive(),
});

export type Entity = z.infer<typeof EntitySchema>;

// Relationship between entities
export const RelationshipSchema = z.object({
  id: z.string().uuid(),
  sourceId: z.string().uuid(),
  targetId: z.string().uuid(),
  type: z.string().min(1),
  properties: z.record(z.string(), z.unknown()),
  strength: z.number().min(0).max(1),
  createdAt: z.number().int().positive(),
});

export type Relationship = z.infer<typeof RelationshipSchema>;

// Session transcript
export const TranscriptSchema = z.object({
  sessionId: z.string().min(1),
  messages: z.array(MemoryEntrySchema),
  summary: z.string().optional(),
  totalTokens: z.number().int().nonnegative(),
  createdAt: z.number().int().positive(),
  updatedAt: z.number().int().positive(),
});

export type Transcript = z.infer<typeof TranscriptSchema>;

// Search result with relevance score
export interface SearchResult {
  entry: MemoryEntry;
  score: number; // 0.0 - 1.0 relevance score
  source: "short-term" | "working" | "long-term";
}

// Memory service configuration
export interface MemoryConfig {
  /** Data directory for persistence */
  dataDir: string;
  /** Maximum tokens for short-term memory context */
  maxContextTokens: number;
  /** Short-term memory importance decay rate per minute */
  importanceDecayRate: number;
  /** Enable encryption for working memory */
  encryptTranscripts: boolean;
  /** Session encryption key (from vault) */
  encryptionKey?: string;
  /** Embedding model for long-term memory */
  embeddingModel?: string;
}

export const DEFAULT_MEMORY_CONFIG: Omit<MemoryConfig, "dataDir"> = {
  maxContextTokens: 8000,
  importanceDecayRate: 0.01,
  encryptTranscripts: true,
  embeddingModel: "text-embedding-3-small",
};

// Utility function to convert LLMMessage to MemoryEntry
export function messageToEntry(
  message: LLMMessage,
  options?: { importance?: number; tokenCount?: number }
): MemoryEntry {
  return {
    id: crypto.randomUUID(),
    role: message.role,
    content: message.content,
    name: message.name,
    toolCallId: message.toolCallId,
    timestamp: Date.now(),
    importance: options?.importance ?? 0.5,
    tokenCount: options?.tokenCount ?? estimateTokens(message.content),
  };
}

// Utility function to convert MemoryEntry to LLMMessage
export function entryToMessage(entry: MemoryEntry): LLMMessage {
  const message: LLMMessage = {
    role: entry.role,
    content: entry.content,
  };

  if (entry.name !== undefined) {
    message.name = entry.name;
  }

  if (entry.toolCallId !== undefined) {
    message.toolCallId = entry.toolCallId;
  }

  return message;
}

// Simple token estimation (roughly 4 chars per token for English)
export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}
