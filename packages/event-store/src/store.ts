/**
 * SQLite-based event store with hash chain
 */

import { Database } from "bun:sqlite";
import { existsSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";
import type { AuditEvent, EventInput } from "./types.js";
import { type ChainVerificationResult, computeEventHash, verifyChain } from "./verify.js";

export interface EventStoreOptions {
  /** Path to SQLite database file */
  dbPath: string;
  /** Enable WAL mode for better concurrency (default: true) */
  walMode?: boolean;
}

export interface EventStore {
  /** Append a new event to the store */
  append(event: EventInput): Promise<AuditEvent>;
  /** Get an event by ID */
  getById(id: string): Promise<AuditEvent | null>;
  /** Get events by type */
  getByType(type: string, limit?: number): Promise<AuditEvent[]>;
  /** Get events in a time range */
  getRange(from: number, to: number): Promise<AuditEvent[]>;
  /** Get the latest N events */
  getLatest(limit?: number): Promise<AuditEvent[]>;
  /** Get events by actor */
  getByActor(actor: string, limit?: number): Promise<AuditEvent[]>;
  /** Verify the integrity of the chain */
  verify(): Promise<ChainVerificationResult>;
  /** Get total event count */
  count(): number;
  /** Close the database connection */
  close(): void;
}

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS events (
    id TEXT PRIMARY KEY,
    timestamp INTEGER NOT NULL,
    type TEXT NOT NULL,
    actor TEXT NOT NULL,
    payload TEXT,
    previousHash TEXT NOT NULL,
    hash TEXT NOT NULL
  );
  
  CREATE INDEX IF NOT EXISTS idx_events_timestamp ON events(timestamp);
  CREATE INDEX IF NOT EXISTS idx_events_type ON events(type);
  CREATE INDEX IF NOT EXISTS idx_events_actor ON events(actor);
`;

export function createEventStore(options: EventStoreOptions): EventStore {
  const { dbPath, walMode = true } = options;

  // Ensure directory exists
  const dir = dirname(dbPath);
  if (dir && !existsSync(dir)) {
    mkdirSync(dir, { recursive: true });
  }

  // Open database
  const db = new Database(dbPath);

  // Enable WAL mode for better concurrency
  if (walMode) {
    db.run("PRAGMA journal_mode = WAL");
  }

  // Create schema
  db.run(SCHEMA);

  // Prepared statements
  const insertStmt = db.prepare(`
    INSERT INTO events (id, timestamp, type, actor, payload, previousHash, hash)
    VALUES ($id, $timestamp, $type, $actor, $payload, $previousHash, $hash)
  `);

  const getByIdStmt = db.prepare<AuditEvent, { $id: string }>(
    "SELECT * FROM events WHERE id = $id"
  );

  const getByTypeStmt = db.prepare<AuditEvent, { $type: string; $limit: number }>(
    "SELECT * FROM events WHERE type = $type ORDER BY timestamp DESC LIMIT $limit"
  );

  const getRangeStmt = db.prepare<AuditEvent, { $from: number; $to: number }>(
    "SELECT * FROM events WHERE timestamp >= $from AND timestamp <= $to ORDER BY timestamp ASC"
  );

  const getLatestStmt = db.prepare<AuditEvent, { $limit: number }>(
    "SELECT * FROM events ORDER BY timestamp DESC LIMIT $limit"
  );

  const getByActorStmt = db.prepare<AuditEvent, { $actor: string; $limit: number }>(
    "SELECT * FROM events WHERE actor = $actor ORDER BY timestamp DESC LIMIT $limit"
  );

  const getLastHashStmt = db.prepare<{ hash: string }, []>(
    "SELECT hash FROM events ORDER BY timestamp DESC LIMIT 1"
  );

  const countStmt = db.prepare<{ count: number }, []>("SELECT COUNT(*) as count FROM events");

  function parseEvent(row: AuditEvent): AuditEvent {
    return {
      ...row,
      payload: typeof row.payload === "string" ? JSON.parse(row.payload) : row.payload,
    };
  }

  return {
    async append(input: EventInput): Promise<AuditEvent> {
      const id = crypto.randomUUID();
      const timestamp = Date.now();

      // Get previous hash
      const lastRow = getLastHashStmt.get();
      const previousHash = lastRow?.hash ?? "";

      // Build event without hash
      const eventWithoutHash: Omit<AuditEvent, "hash"> = {
        id,
        timestamp,
        type: input.type,
        actor: input.actor,
        payload: input.payload ?? null,
        previousHash,
      };

      // Compute hash
      const hash = await computeEventHash(eventWithoutHash);

      // Insert into database
      insertStmt.run({
        $id: id,
        $timestamp: timestamp,
        $type: input.type,
        $actor: input.actor,
        $payload: JSON.stringify(input.payload ?? null),
        $previousHash: previousHash,
        $hash: hash,
      });

      return { ...eventWithoutHash, hash };
    },

    async getById(id: string): Promise<AuditEvent | null> {
      const row = getByIdStmt.get({ $id: id });
      return row ? parseEvent(row) : null;
    },

    async getByType(type: string, limit = 100): Promise<AuditEvent[]> {
      const rows = getByTypeStmt.all({ $type: type, $limit: limit });
      return rows.map(parseEvent);
    },

    async getRange(from: number, to: number): Promise<AuditEvent[]> {
      const rows = getRangeStmt.all({ $from: from, $to: to });
      return rows.map(parseEvent);
    },

    async getLatest(limit = 100): Promise<AuditEvent[]> {
      const rows = getLatestStmt.all({ $limit: limit });
      return rows.map(parseEvent);
    },

    async getByActor(actor: string, limit = 100): Promise<AuditEvent[]> {
      const rows = getByActorStmt.all({ $actor: actor, $limit: limit });
      return rows.map(parseEvent);
    },

    async verify(): Promise<ChainVerificationResult> {
      return verifyChain(db);
    },

    count(): number {
      const row = countStmt.get();
      return row?.count ?? 0;
    },

    close(): void {
      db.close();
    },
  };
}
