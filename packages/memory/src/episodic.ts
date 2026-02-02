/**
 * Episodic Memory (Event Store Integration)
 *
 * Full replayable history of all events for time-travel
 * debugging and context restoration.
 */

import type { LLMMessage } from "@artemis/core";
import { createEventStore } from "@artemis/event-store";
import type { AuditEvent } from "@artemis/event-store";
import { type MemoryEntry, messageToEntry } from "./types.js";

export interface EpisodicMemory {
  /** Record a message event */
  recordMessage(sessionId: string, message: LLMMessage, actor: string): Promise<void>;

  /** Record a tool execution event */
  recordToolCall(
    sessionId: string,
    toolName: string,
    input: unknown,
    output: unknown,
    actor: string
  ): Promise<void>;

  /** Record a custom event */
  recordEvent(sessionId: string, eventType: string, payload: unknown, actor: string): Promise<void>;

  /** Get all events for a session */
  getSessionHistory(
    sessionId: string,
    options?: { from?: number; to?: number; limit?: number }
  ): Promise<EpisodicEvent[]>;

  /** Get events by type */
  getEventsByType(eventType: string, options?: { limit?: number }): Promise<EpisodicEvent[]>;

  /** Replay session to a specific point in time */
  replayTo(sessionId: string, timestamp: number): Promise<MemoryEntry[]>;

  /** Verify event chain integrity */
  verifyIntegrity(): Promise<{ valid: boolean; errors: string[] }>;

  /** Close the event store */
  close(): void;
}

export interface EpisodicEvent {
  id: string;
  sessionId: string;
  type: string;
  actor: string;
  payload: unknown;
  timestamp: number;
  hash: string;
  previousHash: string;
}

export interface EpisodicMemoryOptions {
  /** Event store database path */
  dbPath: string;
}

// Event type constants
export const EVENT_TYPES = {
  MESSAGE: "memory:message",
  TOOL_CALL: "memory:tool_call",
  TOOL_RESULT: "memory:tool_result",
  SUMMARY: "memory:summary",
  SESSION_START: "memory:session_start",
  SESSION_END: "memory:session_end",
} as const;

/**
 * Create a new episodic memory instance
 */
export function createEpisodicMemory(options: EpisodicMemoryOptions): EpisodicMemory {
  const { dbPath } = options;

  const store = createEventStore({ dbPath });

  function auditEventToEpisodic(event: AuditEvent): EpisodicEvent {
    const payload = event.payload as { sessionId?: string };
    return {
      id: event.id,
      sessionId: payload?.sessionId ?? "",
      type: event.type,
      actor: event.actor,
      payload: event.payload,
      timestamp: event.timestamp,
      hash: event.hash,
      previousHash: event.previousHash,
    };
  }

  return {
    async recordMessage(sessionId: string, message: LLMMessage, actor: string): Promise<void> {
      const entry = messageToEntry(message);

      await store.append({
        type: EVENT_TYPES.MESSAGE,
        actor,
        payload: {
          sessionId,
          entry,
        },
      });
    },

    async recordToolCall(
      sessionId: string,
      toolName: string,
      input: unknown,
      output: unknown,
      actor: string
    ): Promise<void> {
      await store.append({
        type: EVENT_TYPES.TOOL_CALL,
        actor,
        payload: {
          sessionId,
          toolName,
          input,
          output,
        },
      });
    },

    async recordEvent(
      sessionId: string,
      eventType: string,
      payload: unknown,
      actor: string
    ): Promise<void> {
      await store.append({
        type: eventType,
        actor,
        payload: {
          sessionId,
          ...(typeof payload === "object" && payload !== null ? payload : { data: payload }),
        },
      });
    },

    async getSessionHistory(
      sessionId: string,
      options?: { from?: number; to?: number; limit?: number }
    ): Promise<EpisodicEvent[]> {
      let allEvents: AuditEvent[];

      if (options?.from !== undefined && options?.to !== undefined) {
        allEvents = await store.getRange(options.from, options.to);
      } else {
        allEvents = await store.getLatest(options?.limit ?? 1000);
      }

      // Filter by session ID and convert
      return allEvents
        .filter((event) => {
          const payload = event.payload as { sessionId?: string };
          return payload?.sessionId === sessionId;
        })
        .map(auditEventToEpisodic);
    },

    async getEventsByType(
      eventType: string,
      options?: { limit?: number }
    ): Promise<EpisodicEvent[]> {
      const events = await store.getByType(eventType, options?.limit ?? 100);
      return events.map(auditEventToEpisodic);
    },

    async replayTo(sessionId: string, timestamp: number): Promise<MemoryEntry[]> {
      const events = await this.getSessionHistory(sessionId, { to: timestamp });

      // Extract message entries from events
      const entries: MemoryEntry[] = [];

      for (const event of events) {
        if (event.type === EVENT_TYPES.MESSAGE) {
          const payload = event.payload as { entry?: MemoryEntry };
          if (payload.entry) {
            entries.push(payload.entry);
          }
        }
      }

      return entries;
    },

    async verifyIntegrity(): Promise<{ valid: boolean; errors: string[] }> {
      const result = await store.verify();
      const errors: string[] = [];

      if (!result.valid && result.brokenAt) {
        errors.push(
          `Chain broken at event ${result.brokenAt.eventId}: expected hash ${result.brokenAt.expectedHash}, got ${result.brokenAt.actualHash}`
        );
      }

      return { valid: result.valid, errors };
    },

    close(): void {
      store.close();
    },
  };
}
