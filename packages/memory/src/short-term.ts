/**
 * Short-Term Memory (RAM)
 *
 * Sliding window buffer with importance scoring for immediate context.
 * Messages decay in importance over time.
 */

import type { LLMMessage } from "@artemis/core";
import { type MemoryEntry, entryToMessage, estimateTokens, messageToEntry } from "./types.js";

export interface ShortTermMemory {
  /** Add a message to short-term memory */
  add(message: LLMMessage, importance?: number): void;

  /** Get context messages within token limit */
  getContext(maxTokens: number): LLMMessage[];

  /** Get all entries with current importance scores */
  getEntries(): MemoryEntry[];

  /** Clear all short-term memory */
  clear(): void;

  /** Get total token count */
  getTokenCount(): number;

  /** Mark a message as important (boost its score) */
  boost(messageId: string, amount?: number): void;

  /** Apply time-based importance decay */
  decay(): void;
}

export interface ShortTermMemoryOptions {
  /** Maximum entries to keep (LRU eviction) */
  maxEntries?: number;
  /** Importance decay rate per minute (0-1) */
  decayRate?: number;
  /** Minimum importance before eviction */
  minImportance?: number;
}

const DEFAULT_OPTIONS: Required<ShortTermMemoryOptions> = {
  maxEntries: 100,
  decayRate: 0.01,
  minImportance: 0.1,
};

/**
 * Create a new short-term memory instance
 */
export function createShortTermMemory(options: ShortTermMemoryOptions = {}): ShortTermMemory {
  const config = { ...DEFAULT_OPTIONS, ...options };

  const entries: MemoryEntry[] = [];
  let lastDecayTime = Date.now();

  function applyDecay(): void {
    const now = Date.now();
    const minutesElapsed = (now - lastDecayTime) / 60000;

    if (minutesElapsed < 1) return;

    const decayFactor = 1 - config.decayRate * minutesElapsed;

    for (const entry of entries) {
      entry.importance = Math.max(0, entry.importance * decayFactor);
    }

    // Remove entries below minimum importance
    const toRemove = entries.filter((e) => e.importance < config.minImportance);
    for (const entry of toRemove) {
      const idx = entries.indexOf(entry);
      if (idx > -1) entries.splice(idx, 1);
    }

    lastDecayTime = now;
  }

  function enforceMaxEntries(): void {
    while (entries.length > config.maxEntries) {
      // Find and remove lowest importance entry
      let minIdx = 0;
      let minImportance = entries[0]?.importance ?? Number.POSITIVE_INFINITY;

      for (let i = 1; i < entries.length; i++) {
        const entry = entries[i];
        if (entry && entry.importance < minImportance) {
          minImportance = entry.importance;
          minIdx = i;
        }
      }

      entries.splice(minIdx, 1);
    }
  }

  return {
    add(message: LLMMessage, importance = 0.5): void {
      applyDecay();

      // Boost importance for system messages and tool calls
      let adjustedImportance = importance;
      if (message.role === "system") {
        adjustedImportance = Math.max(importance, 0.9);
      } else if (message.role === "tool") {
        adjustedImportance = Math.max(importance, 0.7);
      }

      const entry = messageToEntry(message, {
        importance: adjustedImportance,
        tokenCount: estimateTokens(message.content),
      });

      entries.push(entry);
      enforceMaxEntries();
    },

    getContext(maxTokens: number): LLMMessage[] {
      applyDecay();

      // Sort by importance (descending), then by timestamp (recent first)
      const sorted = [...entries].sort((a, b) => {
        const importanceDiff = b.importance - a.importance;
        if (Math.abs(importanceDiff) > 0.1) return importanceDiff;
        return b.timestamp - a.timestamp;
      });

      // Select messages within token budget
      const result: LLMMessage[] = [];
      let tokenCount = 0;

      // Always include system messages first
      const systemMessages = sorted.filter((e) => e.role === "system");
      for (const entry of systemMessages) {
        if (tokenCount + entry.tokenCount <= maxTokens) {
          result.push(entryToMessage(entry));
          tokenCount += entry.tokenCount;
        }
      }

      // Add other messages by importance
      const otherMessages = sorted.filter((e) => e.role !== "system");
      for (const entry of otherMessages) {
        if (tokenCount + entry.tokenCount <= maxTokens) {
          result.push(entryToMessage(entry));
          tokenCount += entry.tokenCount;
        }
      }

      // Re-sort by timestamp for proper conversation order
      result.sort((a, b) => {
        const aEntry = entries.find((e) => e.content === a.content);
        const bEntry = entries.find((e) => e.content === b.content);
        return (aEntry?.timestamp ?? 0) - (bEntry?.timestamp ?? 0);
      });

      return result;
    },

    getEntries(): MemoryEntry[] {
      applyDecay();
      return [...entries];
    },

    clear(): void {
      entries.length = 0;
      lastDecayTime = Date.now();
    },

    getTokenCount(): number {
      return entries.reduce((sum, e) => sum + e.tokenCount, 0);
    },

    boost(messageId: string, amount = 0.2): void {
      const entry = entries.find((e) => e.id === messageId);
      if (entry) {
        entry.importance = Math.min(1, entry.importance + amount);
      }
    },

    decay(): void {
      applyDecay();
    },
  };
}
