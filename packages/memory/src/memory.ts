/**
 * Memory Service
 *
 * Unified interface combining all 4 memory layers:
 * - Short-Term (RAM): Immediate context
 * - Working (SQLite): Session transcripts
 * - Long-Term (Vector + Graph): Semantic knowledge
 * - Episodic (Event Store): Full history
 */

import { join } from "node:path";
import type { LLMMessage } from "@artemis/core";
import { type EpisodicMemory, createEpisodicMemory } from "./episodic.js";
import {
  type LongTermMemory,
  type LongTermMemoryOptions,
  createLongTermMemory,
  getDefaultLongTermMemoryPath,
} from "./long-term.js";
import { type ShortTermMemory, createShortTermMemory } from "./short-term.js";
import {
  DEFAULT_MEMORY_CONFIG,
  type Entity,
  type MemoryConfig,
  type MemoryEntry,
  type Relationship,
  type SearchResult,
  entryToMessage,
} from "./types.js";
import {
  type WorkingMemory,
  type WorkingMemoryOptions,
  createWorkingMemory,
  getDefaultWorkingMemoryPath,
} from "./working.js";

export interface MemoryService {
  // === Short-term operations ===
  /** Add a message to the current context */
  addToContext(message: LLMMessage, importance?: number): void;

  /** Get context messages within token limit */
  getContext(maxTokens?: number): LLMMessage[];

  /** Clear short-term context */
  clearContext(): void;

  /** Boost importance of a message */
  boostMessage(messageId: string, amount?: number): void;

  // === Working memory operations ===
  /** Save a message to a session transcript */
  saveMessage(sessionId: string, message: LLMMessage, importance?: number): Promise<void>;

  /** Load all messages from a session */
  loadSession(sessionId: string): Promise<LLMMessage[]>;

  /** Get or generate a session summary */
  getSummary(sessionId: string): Promise<string | null>;

  /** Set a session summary */
  setSummary(sessionId: string, summary: string): Promise<void>;

  /** List all sessions */
  listSessions(): Promise<string[]>;

  /** Delete a session */
  deleteSession(sessionId: string): Promise<void>;

  // === Long-term operations ===
  /** Search for similar memories */
  search(query: string, limit?: number): Promise<SearchResult[]>;

  /** Add a memory to long-term storage */
  remember(entry: MemoryEntry, embedding?: number[]): Promise<void>;

  /** Add an entity to the knowledge graph */
  addEntity(entity: Omit<Entity, "id" | "createdAt" | "updatedAt">): Promise<Entity>;

  /** Update an entity */
  updateEntity(id: string, updates: Partial<Entity>): Promise<Entity | null>;

  /** Search for entities */
  searchEntities(query: string, type?: string): Promise<Entity[]>;

  /** Add a relationship between entities */
  addRelationship(rel: Omit<Relationship, "id" | "createdAt">): Promise<Relationship>;

  /** Query the knowledge graph */
  queryGraph(
    startEntityId: string,
    maxDepth?: number
  ): Promise<{ entities: Entity[]; relationships: Relationship[] }>;

  // === Episodic operations ===
  /** Record a message event */
  recordMessage(sessionId: string, message: LLMMessage, actor: string): Promise<void>;

  /** Record a tool call event */
  recordToolCall(
    sessionId: string,
    toolName: string,
    input: unknown,
    output: unknown,
    actor: string
  ): Promise<void>;

  /** Get session history from event log */
  getHistory(
    sessionId: string,
    options?: { from?: number; to?: number; limit?: number }
  ): Promise<MemoryEntry[]>;

  /** Replay session to a specific point in time */
  replayTo(sessionId: string, timestamp: number): Promise<MemoryEntry[]>;

  /** Verify event store integrity */
  verifyIntegrity(): Promise<{ valid: boolean; errors: string[] }>;

  // === Lifecycle ===
  /** Close all database connections */
  close(): void;

  // === Layer access ===
  /** Get the short-term memory layer */
  readonly shortTerm: ShortTermMemory;

  /** Get the working memory layer */
  readonly working: WorkingMemory;

  /** Get the long-term memory layer */
  readonly longTerm: LongTermMemory;

  /** Get the episodic memory layer */
  readonly episodic: EpisodicMemory;
}

export interface MemoryServiceOptions extends Partial<MemoryConfig> {
  /** Data directory (required) */
  dataDir: string;
  /** Function to generate embeddings (optional) */
  generateEmbedding?: (text: string) => Promise<number[]>;
}

/**
 * Create a new memory service with all 4 layers
 */
export function createMemoryService(options: MemoryServiceOptions): MemoryService {
  const config: MemoryConfig = {
    ...DEFAULT_MEMORY_CONFIG,
    ...options,
  };

  // Initialize all layers
  const shortTerm = createShortTermMemory({
    maxEntries: 100,
    decayRate: config.importanceDecayRate,
    minImportance: 0.1,
  });

  const workingOptions: WorkingMemoryOptions = {
    dbPath: getDefaultWorkingMemoryPath(config.dataDir),
    encrypt: config.encryptTranscripts,
  };

  if (config.encryptionKey) {
    workingOptions.encryptionKey = config.encryptionKey;
  }

  const working = createWorkingMemory(workingOptions);

  const longTermOptions: LongTermMemoryOptions = {
    dbPath: getDefaultLongTermMemoryPath(config.dataDir),
  };

  if (options.generateEmbedding) {
    longTermOptions.generateEmbedding = options.generateEmbedding;
  }

  const longTerm = createLongTermMemory(longTermOptions);

  const episodic = createEpisodicMemory({
    dbPath: join(config.dataDir, "memory", "events.db"),
  });

  return {
    // Short-term operations
    addToContext(message: LLMMessage, importance?: number): void {
      shortTerm.add(message, importance);
    },

    getContext(maxTokens = config.maxContextTokens): LLMMessage[] {
      return shortTerm.getContext(maxTokens);
    },

    clearContext(): void {
      shortTerm.clear();
    },

    boostMessage(messageId: string, amount?: number): void {
      shortTerm.boost(messageId, amount);
    },

    // Working memory operations
    async saveMessage(sessionId: string, message: LLMMessage, importance?: number): Promise<void> {
      await working.saveMessage(sessionId, message, importance);
    },

    async loadSession(sessionId: string): Promise<LLMMessage[]> {
      return working.loadSession(sessionId);
    },

    async getSummary(sessionId: string): Promise<string | null> {
      return working.getSummary(sessionId);
    },

    async setSummary(sessionId: string, summary: string): Promise<void> {
      await working.setSummary(sessionId, summary);
    },

    async listSessions(): Promise<string[]> {
      return working.listSessions();
    },

    async deleteSession(sessionId: string): Promise<void> {
      await working.deleteSession(sessionId);
    },

    // Long-term operations
    async search(query: string, limit?: number): Promise<SearchResult[]> {
      return longTerm.search(query, limit);
    },

    async remember(entry: MemoryEntry, embedding?: number[]): Promise<void> {
      await longTerm.addEntry(entry, embedding);
    },

    async addEntity(entity: Omit<Entity, "id" | "createdAt" | "updatedAt">): Promise<Entity> {
      return longTerm.addEntity(entity);
    },

    async updateEntity(id: string, updates: Partial<Entity>): Promise<Entity | null> {
      return longTerm.updateEntity(id, updates);
    },

    async searchEntities(query: string, type?: string): Promise<Entity[]> {
      return longTerm.searchEntities(query, type);
    },

    async addRelationship(rel: Omit<Relationship, "id" | "createdAt">): Promise<Relationship> {
      return longTerm.addRelationship(rel);
    },

    async queryGraph(
      startEntityId: string,
      maxDepth?: number
    ): Promise<{ entities: Entity[]; relationships: Relationship[] }> {
      return longTerm.queryGraph(startEntityId, maxDepth);
    },

    // Episodic operations
    async recordMessage(sessionId: string, message: LLMMessage, actor: string): Promise<void> {
      await episodic.recordMessage(sessionId, message, actor);
    },

    async recordToolCall(
      sessionId: string,
      toolName: string,
      input: unknown,
      output: unknown,
      actor: string
    ): Promise<void> {
      await episodic.recordToolCall(sessionId, toolName, input, output, actor);
    },

    async getHistory(
      sessionId: string,
      options?: { from?: number; to?: number; limit?: number }
    ): Promise<MemoryEntry[]> {
      const events = await episodic.getSessionHistory(sessionId, options);
      return events
        .filter((e) => e.type === "memory:message")
        .map((e) => {
          const payload = e.payload as { entry?: MemoryEntry };
          return payload.entry;
        })
        .filter((entry): entry is MemoryEntry => entry !== undefined);
    },

    async replayTo(sessionId: string, timestamp: number): Promise<MemoryEntry[]> {
      return episodic.replayTo(sessionId, timestamp);
    },

    async verifyIntegrity(): Promise<{ valid: boolean; errors: string[] }> {
      return episodic.verifyIntegrity();
    },

    // Lifecycle
    close(): void {
      working.close();
      longTerm.close();
      episodic.close();
    },

    // Layer access
    get shortTerm() {
      return shortTerm;
    },
    get working() {
      return working;
    },
    get longTerm() {
      return longTerm;
    },
    get episodic() {
      return episodic;
    },
  };
}

/**
 * Convenience function to restore context from working memory
 */
export async function restoreContext(
  memory: MemoryService,
  sessionId: string,
  maxTokens?: number
): Promise<LLMMessage[]> {
  // Clear current short-term memory
  memory.clearContext();

  // Load session from working memory
  const messages = await memory.loadSession(sessionId);

  // Add messages to short-term memory with recency-based importance
  for (let i = 0; i < messages.length; i++) {
    const message = messages[i];
    if (!message) continue;
    // More recent messages get higher importance
    const importance = 0.3 + (i / messages.length) * 0.5;
    memory.addToContext(message, importance);
  }

  // Return the context
  return memory.getContext(maxTokens);
}

/**
 * Convenience function to flush short-term to working memory
 */
export async function flushToWorking(memory: MemoryService, sessionId: string): Promise<void> {
  const entries = memory.shortTerm.getEntries();

  for (const entry of entries) {
    await memory.saveMessage(sessionId, entryToMessage(entry), entry.importance);
  }
}
