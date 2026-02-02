/**
 * Long-Term Memory (Vector + Graph)
 *
 * Semantic knowledge store combining vector embeddings
 * and a knowledge graph for entity relationships.
 *
 * Supports pluggable vector database backends via VectorDatabase interface.
 */

import { Database } from "bun:sqlite";
import { existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import type { Entity, MemoryEntry, Relationship, SearchResult } from "./types.js";
import {
  createVectorDatabase,
  generateVectorId,
  cosineSimilarity as vectorCosineSimilarity,
} from "./vector/index.js";
import type { VectorCollection, VectorDatabase, VectorDatabaseConfig } from "./vector/types.js";

export interface LongTermMemory {
  // Vector operations
  /** Add a memory entry with its embedding */
  addEntry(entry: MemoryEntry, embedding?: number[]): Promise<void>;

  /** Search for similar entries using vector similarity */
  search(query: string, limit?: number): Promise<SearchResult[]>;

  /** Search using a pre-computed embedding */
  searchByEmbedding(embedding: number[], limit?: number): Promise<SearchResult[]>;

  // Entity operations
  /** Add an entity to the knowledge graph */
  addEntity(entity: Omit<Entity, "id" | "createdAt" | "updatedAt">): Promise<Entity>;

  /** Update an entity */
  updateEntity(id: string, updates: Partial<Entity>): Promise<Entity | null>;

  /** Get an entity by ID */
  getEntity(id: string): Promise<Entity | null>;

  /** Search entities by name or type */
  searchEntities(query: string, type?: string): Promise<Entity[]>;

  // Relationship operations
  /** Add a relationship between entities */
  addRelationship(rel: Omit<Relationship, "id" | "createdAt">): Promise<Relationship>;

  /** Get relationships for an entity */
  getRelationships(entityId: string, direction?: "in" | "out" | "both"): Promise<Relationship[]>;

  /** Query the graph for connected entities */
  queryGraph(
    startEntityId: string,
    maxDepth?: number
  ): Promise<{ entities: Entity[]; relationships: Relationship[] }>;

  /** Close the database connection */
  close(): void;
}

export interface LongTermMemoryOptions {
  /** Database file path for SQLite (entries, entities, relationships) */
  dbPath: string;
  /** Embedding dimension (default: 1536 for OpenAI embeddings) */
  embeddingDimension?: number | undefined;
  /** Function to generate embeddings (injected) */
  generateEmbedding?: ((text: string) => Promise<number[]>) | undefined;
  /**
   * Vector database configuration. If provided, vectors will be stored
   * in the specified vector database instead of in-memory.
   * Supports: sqlite, chromadb, memory
   */
  vectorDatabase?: VectorDatabaseConfig | undefined;
  /** Collection name for vectors (default: "long_term_memories") */
  vectorCollectionName?: string | undefined;
}

const SCHEMA = `
  -- Vector storage for semantic search
  CREATE TABLE IF NOT EXISTS vectors (
    id TEXT PRIMARY KEY,
    entry_id TEXT NOT NULL,
    embedding BLOB NOT NULL,
    created_at INTEGER NOT NULL
  );

  -- Memory entries for long-term storage
  CREATE TABLE IF NOT EXISTS entries (
    id TEXT PRIMARY KEY,
    role TEXT NOT NULL,
    content TEXT NOT NULL,
    name TEXT,
    tool_call_id TEXT,
    importance REAL DEFAULT 0.5,
    token_count INTEGER DEFAULT 0,
    timestamp INTEGER NOT NULL,
    created_at INTEGER NOT NULL
  );

  -- Knowledge graph entities
  CREATE TABLE IF NOT EXISTS entities (
    id TEXT PRIMARY KEY,
    type TEXT NOT NULL,
    name TEXT NOT NULL,
    properties TEXT NOT NULL DEFAULT '{}',
    embedding BLOB,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_entities_type ON entities(type);
  CREATE INDEX IF NOT EXISTS idx_entities_name ON entities(name);

  -- Knowledge graph relationships
  CREATE TABLE IF NOT EXISTS relationships (
    id TEXT PRIMARY KEY,
    source_id TEXT NOT NULL,
    target_id TEXT NOT NULL,
    type TEXT NOT NULL,
    properties TEXT NOT NULL DEFAULT '{}',
    strength REAL DEFAULT 1.0,
    created_at INTEGER NOT NULL,
    FOREIGN KEY (source_id) REFERENCES entities(id) ON DELETE CASCADE,
    FOREIGN KEY (target_id) REFERENCES entities(id) ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS idx_rel_source ON relationships(source_id);
  CREATE INDEX IF NOT EXISTS idx_rel_target ON relationships(target_id);
  CREATE INDEX IF NOT EXISTS idx_rel_type ON relationships(type);
`;

// Use cosineSimilarity from vector module
const cosineSimilarity = vectorCosineSimilarity;

/**
 * Serialize embedding to buffer
 */
function embeddingToBuffer(embedding: number[]): Buffer {
  const buffer = Buffer.alloc(embedding.length * 4);
  for (let i = 0; i < embedding.length; i++) {
    buffer.writeFloatLE(embedding[i] ?? 0, i * 4);
  }
  return buffer;
}

/**
 * Deserialize buffer to embedding
 */
function bufferToEmbedding(buffer: Buffer): number[] {
  const embedding: number[] = [];
  for (let i = 0; i < buffer.length; i += 4) {
    embedding.push(buffer.readFloatLE(i));
  }
  return embedding;
}

/**
 * Create a new long-term memory instance
 */
export function createLongTermMemory(options: LongTermMemoryOptions): LongTermMemory {
  const {
    dbPath,
    generateEmbedding,
    embeddingDimension = 1536,
    vectorDatabase: vectorDbConfig,
    vectorCollectionName = "long_term_memories",
  } = options;

  // Ensure directory exists
  const dir = dirname(dbPath);
  if (dir && dir !== "." && !existsSync(dir)) {
    mkdirSync(dir, { recursive: true });
  }

  const db = new Database(dbPath, { create: true });
  db.exec("PRAGMA foreign_keys = ON;");
  db.exec("PRAGMA journal_mode = WAL;");
  db.exec(SCHEMA);

  // Vector database support
  let vectorDb: VectorDatabase | null = null;
  let vectorCollection: VectorCollection | null = null;

  // Legacy in-memory cache (used when no vectorDatabase is configured)
  let vectorCache: Map<string, { entryId: string; embedding: number[] }> | null = null;

  // Initialize vector storage
  async function initVectorStorage(): Promise<void> {
    if (vectorDbConfig) {
      // Use pluggable vector database
      vectorDb = createVectorDatabase(vectorDbConfig);
      await vectorDb.connect();
      vectorCollection = await vectorDb.getCollection(vectorCollectionName, {
        dimension: embeddingDimension,
        metric: "cosine",
      });
    } else {
      // Fallback to legacy in-memory cache
      vectorCache = loadLegacyVectorCache();
    }
  }

  // Load legacy vector cache from SQLite (backwards compatibility)
  function loadLegacyVectorCache(): Map<string, { entryId: string; embedding: number[] }> {
    const cache = new Map<string, { entryId: string; embedding: number[] }>();
    const rows = db
      .query<{ id: string; entry_id: string; embedding: Buffer }, []>(
        "SELECT id, entry_id, embedding FROM vectors"
      )
      .all();

    for (const row of rows) {
      cache.set(row.id, {
        entryId: row.entry_id,
        embedding: bufferToEmbedding(row.embedding),
      });
    }
    return cache;
  }

  // Initialize vector storage synchronously for backwards compatibility
  // The async init will be called on first vector operation
  let initPromise: Promise<void> | null = null;

  async function ensureInitialized(): Promise<void> {
    if (!initPromise) {
      initPromise = initVectorStorage();
    }
    await initPromise;
  }

  return {
    async addEntry(entry: MemoryEntry, embedding?: number[]): Promise<void> {
      await ensureInitialized();
      const now = Date.now();

      // Store the entry
      db.query(`
        INSERT OR REPLACE INTO entries (id, role, content, name, tool_call_id, importance, token_count, timestamp, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        entry.id,
        entry.role,
        entry.content,
        entry.name ?? null,
        entry.toolCallId ?? null,
        entry.importance,
        entry.tokenCount,
        entry.timestamp,
        now
      );

      // Generate embedding if not provided and we have an embedding function
      let finalEmbedding = embedding;
      if (!finalEmbedding && generateEmbedding) {
        finalEmbedding = await generateEmbedding(entry.content);
      }

      // Store the vector if we have an embedding
      if (finalEmbedding) {
        if (vectorCollection) {
          // Use pluggable vector database
          await vectorCollection.addOne({
            id: generateVectorId(),
            embedding: finalEmbedding,
            metadata: { entryId: entry.id },
            document: entry.content,
            createdAt: now,
          });
        } else if (vectorCache) {
          // Legacy: Store in SQLite and in-memory cache
          const vectorId = crypto.randomUUID();
          db.query(`
            INSERT INTO vectors (id, entry_id, embedding, created_at)
            VALUES (?, ?, ?, ?)
          `).run(vectorId, entry.id, embeddingToBuffer(finalEmbedding), now);

          vectorCache.set(vectorId, {
            entryId: entry.id,
            embedding: finalEmbedding,
          });
        }
      }
    },

    async search(query: string, limit = 10): Promise<SearchResult[]> {
      await ensureInitialized();
      if (!generateEmbedding) {
        // Fallback to keyword search if no embedding function
        return this.searchByKeyword(query, limit);
      }

      const queryEmbedding = await generateEmbedding(query);
      return this.searchByEmbedding(queryEmbedding, limit);
    },

    async searchByEmbedding(embedding: number[], limit = 10): Promise<SearchResult[]> {
      await ensureInitialized();

      let scores: Array<{ entryId: string; score: number }> = [];

      if (vectorCollection) {
        // Use pluggable vector database
        const searchResults = await vectorCollection.search(embedding, { limit });
        scores = searchResults.map((r) => ({
          entryId: r.record.metadata.entryId as string,
          score: r.score,
        }));
      } else if (vectorCache) {
        // Legacy: Calculate similarity for all vectors in memory
        for (const { entryId, embedding: stored } of vectorCache.values()) {
          const score = cosineSimilarity(embedding, stored);
          scores.push({ entryId, score });
        }
        // Sort by score descending and take top N
        scores.sort((a, b) => b.score - a.score);
        scores = scores.slice(0, limit);
      }

      // Fetch full entries
      const results: SearchResult[] = [];
      for (const { entryId, score } of scores) {
        const row = db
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
          >("SELECT * FROM entries WHERE id = ?")
          .get(entryId);

        if (row) {
          results.push({
            entry: {
              id: row.id,
              role: row.role as MemoryEntry["role"],
              content: row.content,
              name: row.name ?? undefined,
              toolCallId: row.tool_call_id ?? undefined,
              importance: row.importance,
              tokenCount: row.token_count,
              timestamp: row.timestamp,
            },
            score,
            source: "long-term",
          });
        }
      }

      return results;
    },

    // Keyword-based fallback search
    searchByKeyword(query: string, limit: number): Promise<SearchResult[]> {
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
          [string, number]
        >("SELECT * FROM entries WHERE content LIKE ? ORDER BY timestamp DESC LIMIT ?")
        .all(`%${query}%`, limit);

      return Promise.resolve(
        rows.map((row) => ({
          entry: {
            id: row.id,
            role: row.role as MemoryEntry["role"],
            content: row.content,
            name: row.name ?? undefined,
            toolCallId: row.tool_call_id ?? undefined,
            importance: row.importance,
            tokenCount: row.token_count,
            timestamp: row.timestamp,
          },
          score: 0.5, // Arbitrary score for keyword matches
          source: "long-term" as const,
        }))
      );
    },

    async addEntity(entity: Omit<Entity, "id" | "createdAt" | "updatedAt">): Promise<Entity> {
      const now = Date.now();
      const id = crypto.randomUUID();

      let embeddingBuffer: Buffer | null = null;
      let embedding: number[] | undefined;

      // Generate embedding for entity name + type
      if (generateEmbedding) {
        embedding = await generateEmbedding(`${entity.type}: ${entity.name}`);
        embeddingBuffer = embeddingToBuffer(embedding);
      }

      db.query(`
        INSERT INTO entities (id, type, name, properties, embedding, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(
        id,
        entity.type,
        entity.name,
        JSON.stringify(entity.properties),
        embeddingBuffer,
        now,
        now
      );

      return {
        id,
        type: entity.type,
        name: entity.name,
        properties: entity.properties,
        embedding,
        createdAt: now,
        updatedAt: now,
      };
    },

    async updateEntity(id: string, updates: Partial<Entity>): Promise<Entity | null> {
      const existing = await this.getEntity(id);
      if (!existing) return null;

      const now = Date.now();
      const newProperties = { ...existing.properties, ...updates.properties };

      db.query(`
        UPDATE entities SET name = ?, type = ?, properties = ?, updated_at = ?
        WHERE id = ?
      `).run(
        updates.name ?? existing.name,
        updates.type ?? existing.type,
        JSON.stringify(newProperties),
        now,
        id
      );

      return {
        ...existing,
        ...updates,
        properties: newProperties,
        updatedAt: now,
      };
    },

    async getEntity(id: string): Promise<Entity | null> {
      const row = db
        .query<
          {
            id: string;
            type: string;
            name: string;
            properties: string;
            embedding: Buffer | null;
            created_at: number;
            updated_at: number;
          },
          [string]
        >("SELECT * FROM entities WHERE id = ?")
        .get(id);

      if (!row) return null;

      return {
        id: row.id,
        type: row.type,
        name: row.name,
        properties: JSON.parse(row.properties),
        embedding: row.embedding ? bufferToEmbedding(row.embedding) : undefined,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
      };
    },

    async searchEntities(query: string, type?: string): Promise<Entity[]> {
      let sql = "SELECT * FROM entities WHERE (name LIKE ? OR type LIKE ?)";
      const params: (string | undefined)[] = [`%${query}%`, `%${query}%`];

      if (type) {
        sql += " AND type = ?";
        params.push(type);
      }

      sql += " ORDER BY updated_at DESC LIMIT 50";

      const rows = db
        .query<
          {
            id: string;
            type: string;
            name: string;
            properties: string;
            embedding: Buffer | null;
            created_at: number;
            updated_at: number;
          },
          string[]
        >(sql)
        .all(...params.filter((p): p is string => p !== undefined));

      return rows.map((row) => ({
        id: row.id,
        type: row.type,
        name: row.name,
        properties: JSON.parse(row.properties),
        embedding: row.embedding ? bufferToEmbedding(row.embedding) : undefined,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
      }));
    },

    async addRelationship(rel: Omit<Relationship, "id" | "createdAt">): Promise<Relationship> {
      const now = Date.now();
      const id = crypto.randomUUID();

      db.query(`
        INSERT INTO relationships (id, source_id, target_id, type, properties, strength, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(
        id,
        rel.sourceId,
        rel.targetId,
        rel.type,
        JSON.stringify(rel.properties),
        rel.strength ?? 1,
        now
      );

      return {
        id,
        sourceId: rel.sourceId,
        targetId: rel.targetId,
        type: rel.type,
        properties: rel.properties,
        strength: rel.strength ?? 1,
        createdAt: now,
      };
    },

    async getRelationships(
      entityId: string,
      direction: "in" | "out" | "both" = "both"
    ): Promise<Relationship[]> {
      let sql: string;

      if (direction === "out") {
        sql = "SELECT * FROM relationships WHERE source_id = ?";
      } else if (direction === "in") {
        sql = "SELECT * FROM relationships WHERE target_id = ?";
      } else {
        sql = "SELECT * FROM relationships WHERE source_id = ? OR target_id = ?";
      }

      const params = direction === "both" ? [entityId, entityId] : [entityId];

      const rows = db
        .query<
          {
            id: string;
            source_id: string;
            target_id: string;
            type: string;
            properties: string;
            strength: number;
            created_at: number;
          },
          string[]
        >(sql)
        .all(...params);

      return rows.map((row) => ({
        id: row.id,
        sourceId: row.source_id,
        targetId: row.target_id,
        type: row.type,
        properties: JSON.parse(row.properties),
        strength: row.strength,
        createdAt: row.created_at,
      }));
    },

    async queryGraph(
      startEntityId: string,
      maxDepth = 2
    ): Promise<{ entities: Entity[]; relationships: Relationship[] }> {
      const visitedEntities = new Set<string>();
      const visitedRelationships = new Set<string>();
      const entities: Entity[] = [];
      const relationships: Relationship[] = [];

      // Use a stack-based approach instead of recursive this binding
      const stack: Array<{ entityId: string; depth: number }> = [
        { entityId: startEntityId, depth: 0 },
      ];

      while (stack.length > 0) {
        const current = stack.pop();
        if (!current) continue;

        const { entityId, depth } = current;
        if (depth > maxDepth || visitedEntities.has(entityId)) continue;
        visitedEntities.add(entityId);

        const entity = await this.getEntity(entityId);
        if (entity) entities.push(entity);

        const rels = await this.getRelationships(entityId, "both");
        for (const rel of rels) {
          if (!visitedRelationships.has(rel.id)) {
            visitedRelationships.add(rel.id);
            relationships.push(rel);

            const nextId = rel.sourceId === entityId ? rel.targetId : rel.sourceId;
            stack.push({ entityId: nextId, depth: depth + 1 });
          }
        }
      }

      return { entities, relationships };
    },

    close(): void {
      // Close vector database if using one
      if (vectorDb) {
        // Fire and forget since close() is synchronous
        vectorDb.disconnect().catch(() => {
          // Ignore disconnect errors
        });
      }
      db.close();
    },
  } as LongTermMemory & {
    searchByKeyword: (query: string, limit: number) => Promise<SearchResult[]>;
  };
}

/**
 * Get the default long-term memory database path
 */
export function getDefaultLongTermMemoryPath(dataDir: string): string {
  return join(dataDir, "memory", "long-term.db");
}
