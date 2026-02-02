/**
 * @artemis/memory
 *
 * 4-Layer Memory System:
 * 1. Short-Term (RAM) - Sliding window buffer with importance scoring
 * 2. Working (SQLite) - Encrypted session transcripts
 * 3. Long-Term (Vector + Graph) - Semantic knowledge store
 * 4. Episodic (Event Store) - Full event history
 */

export const VERSION = "0.1.0";

// Types
export {
  type MemoryEntry,
  type Entity,
  type Relationship,
  type Transcript,
  type SearchResult,
  type MemoryConfig,
  MemoryEntrySchema,
  EntitySchema,
  RelationshipSchema,
  TranscriptSchema,
  DEFAULT_MEMORY_CONFIG,
  messageToEntry,
  entryToMessage,
  estimateTokens,
} from "./types.js";

// Short-term memory (RAM)
export {
  createShortTermMemory,
  type ShortTermMemory,
  type ShortTermMemoryOptions,
} from "./short-term.js";

// Working memory (SQLite)
export {
  createWorkingMemory,
  getDefaultWorkingMemoryPath,
  type WorkingMemory,
  type WorkingMemoryOptions,
} from "./working.js";

// Long-term memory (Vector + Graph)
export {
  createLongTermMemory,
  getDefaultLongTermMemoryPath,
  type LongTermMemory,
  type LongTermMemoryOptions,
} from "./long-term.js";

// Episodic memory (Event Store)
export {
  createEpisodicMemory,
  EVENT_TYPES,
  type EpisodicMemory,
  type EpisodicEvent,
  type EpisodicMemoryOptions,
} from "./episodic.js";

// Main memory service
export {
  createMemoryService,
  restoreContext,
  flushToWorking,
  type MemoryService,
  type MemoryServiceOptions,
} from "./memory.js";

// Degraded memory wrapper
export {
  createDegradedMemoryService,
  type DegradedMemoryConfig,
  type DegradedMemoryEvents,
  type DegradedMemoryService,
  type MemoryBackendType,
} from "./degraded.js";

// Rolling summarization
export {
  createRollingSummarizer,
  createLLMSummarizer,
  type RollingSummarizer,
  type RollingSummarizerOptions,
  type SummarizationResult,
} from "./summarization.js";

// Vector database abstraction layer
export * from "./vector/index.js";
