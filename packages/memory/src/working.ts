/**
 * Working Memory (SQLite)
 *
 * Encrypted session transcripts with rolling summarization.
 * Persists conversations to disk with optional encryption.
 */

import { Database } from "bun:sqlite";
import { existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import type { LLMMessage } from "@artemis/core";
import { decrypt, deriveKey, encrypt, generateSalt } from "@artemis/vault";
import { type MemoryEntry, type Transcript, entryToMessage, messageToEntry } from "./types.js";

export interface WorkingMemory {
  /** Save a message to a session transcript */
  saveMessage(sessionId: string, message: LLMMessage, importance?: number): Promise<void>;

  /** Load all messages from a session */
  loadSession(sessionId: string): Promise<LLMMessage[]>;

  /** Load session entries with metadata */
  loadSessionEntries(sessionId: string): Promise<MemoryEntry[]>;

  /** Get session summary (generates if not exists) */
  getSummary(sessionId: string): Promise<string | null>;

  /** Set session summary */
  setSummary(sessionId: string, summary: string): Promise<void>;

  /** List all session IDs */
  listSessions(): Promise<string[]>;

  /** Delete a session */
  deleteSession(sessionId: string): Promise<void>;

  /** Get session metadata */
  getTranscript(sessionId: string): Promise<Transcript | null>;

  /** Close the database connection */
  close(): void;
}

export interface WorkingMemoryOptions {
  /** Database file path */
  dbPath: string;
  /** Enable encryption for message content */
  encrypt?: boolean;
  /** Encryption key (required if encrypt is true) */
  encryptionKey?: string;
}

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY,
    summary TEXT,
    total_tokens INTEGER DEFAULT 0,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS messages (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL,
    role TEXT NOT NULL,
    content TEXT NOT NULL,
    name TEXT,
    tool_call_id TEXT,
    importance REAL DEFAULT 0.5,
    token_count INTEGER DEFAULT 0,
    timestamp INTEGER NOT NULL,
    FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS idx_messages_session ON messages(session_id);
  CREATE INDEX IF NOT EXISTS idx_messages_timestamp ON messages(timestamp);
`;

/**
 * Create a new working memory instance
 */
export function createWorkingMemory(options: WorkingMemoryOptions): WorkingMemory {
  const { dbPath, encrypt: enableEncrypt = false, encryptionKey } = options;

  if (enableEncrypt && !encryptionKey) {
    throw new Error("Encryption key required when encrypt is enabled");
  }

  // Ensure directory exists
  const dir = dirname(dbPath);
  if (!existsSync(dir)) {
    mkdirSync(dir, { recursive: true });
  }

  const db = new Database(dbPath, { create: true });
  db.exec("PRAGMA foreign_keys = ON;");
  db.exec("PRAGMA journal_mode = WAL;");
  db.exec(SCHEMA);

  // Derive encryption key once if encryption is enabled
  let cryptoKey: CryptoKey | null = null;
  const salt = generateSalt(); // Fixed salt per database instance

  async function getOrCreateCryptoKey(): Promise<CryptoKey> {
    if (cryptoKey) return cryptoKey;
    if (!encryptionKey) throw new Error("Encryption key not set");
    cryptoKey = await deriveKey(encryptionKey, salt);
    return cryptoKey;
  }

  // AES-256-GCM encryption for message content
  async function encryptContent(content: string): Promise<string> {
    if (!enableEncrypt || !encryptionKey) return content;

    const key = await getOrCreateCryptoKey();
    const encrypted = await encrypt(content, key);

    // Store as base64 for SQLite text column
    return Buffer.from(encrypted).toString("base64");
  }

  async function decryptContent(content: string): Promise<string> {
    if (!enableEncrypt || !encryptionKey) return content;

    const key = await getOrCreateCryptoKey();
    const encrypted = Buffer.from(content, "base64");

    return decrypt(new Uint8Array(encrypted), key);
  }

  function ensureSession(sessionId: string): void {
    const existing = db.query("SELECT id FROM sessions WHERE id = ?").get(sessionId);

    if (!existing) {
      const now = Date.now();
      db.query("INSERT INTO sessions (id, created_at, updated_at) VALUES (?, ?, ?)").run(
        sessionId,
        now,
        now
      );
    }
  }

  function updateSessionStats(sessionId: string): void {
    const result = db
      .query<{ total: number }, [string]>(
        "SELECT COALESCE(SUM(token_count), 0) as total FROM messages WHERE session_id = ?"
      )
      .get(sessionId);

    db.query("UPDATE sessions SET total_tokens = ?, updated_at = ? WHERE id = ?").run(
      result?.total ?? 0,
      Date.now(),
      sessionId
    );
  }

  return {
    async saveMessage(sessionId: string, message: LLMMessage, importance = 0.5): Promise<void> {
      ensureSession(sessionId);

      const entry = messageToEntry(message, { importance });
      const encryptedContent = await encryptContent(entry.content);

      db.query(`
        INSERT INTO messages (id, session_id, role, content, name, tool_call_id, importance, token_count, timestamp)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        entry.id,
        sessionId,
        entry.role,
        encryptedContent,
        entry.name ?? null,
        entry.toolCallId ?? null,
        entry.importance,
        entry.tokenCount,
        entry.timestamp
      );

      updateSessionStats(sessionId);
    },

    async loadSession(sessionId: string): Promise<LLMMessage[]> {
      const entries = await this.loadSessionEntries(sessionId);
      return entries.map(entryToMessage);
    },

    async loadSessionEntries(sessionId: string): Promise<MemoryEntry[]> {
      const rows = db
        .query<
          {
            id: string;
            role: string;
            content: string;
            name: string | null;
            tool_call_id: string | null;
            importance: number;
            token_count: number;
            timestamp: number;
          },
          [string]
        >(
          "SELECT id, role, content, name, tool_call_id, importance, token_count, timestamp FROM messages WHERE session_id = ? ORDER BY timestamp ASC"
        )
        .all(sessionId);

      // Decrypt content for each row
      const entries: MemoryEntry[] = [];
      for (const row of rows) {
        entries.push({
          id: row.id,
          role: row.role as MemoryEntry["role"],
          content: await decryptContent(row.content),
          name: row.name ?? undefined,
          toolCallId: row.tool_call_id ?? undefined,
          importance: row.importance,
          tokenCount: row.token_count,
          timestamp: row.timestamp,
        });
      }
      return entries;
    },

    async getSummary(sessionId: string): Promise<string | null> {
      const row = db
        .query<{ summary: string | null }, [string]>("SELECT summary FROM sessions WHERE id = ?")
        .get(sessionId);

      if (!row?.summary) return null;
      return decryptContent(row.summary);
    },

    async setSummary(sessionId: string, summary: string): Promise<void> {
      ensureSession(sessionId);
      const encryptedSummary = await encryptContent(summary);
      db.query("UPDATE sessions SET summary = ?, updated_at = ? WHERE id = ?").run(
        encryptedSummary,
        Date.now(),
        sessionId
      );
    },

    async listSessions(): Promise<string[]> {
      const rows = db
        .query<{ id: string }, []>("SELECT id FROM sessions ORDER BY updated_at DESC")
        .all();

      return rows.map((r) => r.id);
    },

    async deleteSession(sessionId: string): Promise<void> {
      db.query("DELETE FROM sessions WHERE id = ?").run(sessionId);
    },

    async getTranscript(sessionId: string): Promise<Transcript | null> {
      const session = db
        .query<
          {
            id: string;
            summary: string | null;
            total_tokens: number;
            created_at: number;
            updated_at: number;
          },
          [string]
        >("SELECT * FROM sessions WHERE id = ?")
        .get(sessionId);

      if (!session) return null;

      const messages = await this.loadSessionEntries(sessionId);
      const decryptedSummary = session.summary ? await decryptContent(session.summary) : undefined;

      return {
        sessionId: session.id,
        messages,
        summary: decryptedSummary,
        totalTokens: session.total_tokens,
        createdAt: session.created_at,
        updatedAt: session.updated_at,
      };
    },

    close(): void {
      db.close();
    },
  };
}

/**
 * Get the default working memory database path
 */
export function getDefaultWorkingMemoryPath(dataDir: string): string {
  return join(dataDir, "memory", "working.db");
}
