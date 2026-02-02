/**
 * SQLite Vector Database
 *
 * Local vector database implementation using Bun's SQLite.
 * Uses in-memory caching for fast similarity search.
 * Perfect for development and small-scale deployments.
 */

import { Database } from "bun:sqlite";
import { existsSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";
import type {
  CollectionInfo,
  CollectionOptions,
  DatabaseInfo,
  DistanceMetric,
  MetadataFilter,
  SQLiteVectorConfig,
  VectorCollection,
  VectorDatabase,
  VectorRecord,
  VectorSearchOptions,
  VectorSearchResult,
} from "./types.js";
import {
  cosineSimilarity,
  dotProduct,
  euclideanDistance,
  generateVectorId,
  matchesFilter,
} from "./types.js";

// =============================================================================
// SQLite Vector Collection
// =============================================================================

interface SQLiteCollectionOptions {
  db: Database;
  name: string;
  dimension: number;
  metric: DistanceMetric;
  metadata: Record<string, unknown>;
}

class SQLiteVectorCollection implements VectorCollection {
  readonly name: string;
  private readonly db: Database;
  private readonly dimension: number;
  private readonly metric: DistanceMetric;
  private readonly collectionMetadata: Record<string, unknown>;

  // In-memory cache for fast similarity search
  private vectorCache: Map<string, { embedding: number[]; metadata: Record<string, unknown> }>;
  private cacheLoaded = false;

  constructor(options: SQLiteCollectionOptions) {
    this.name = options.name;
    this.db = options.db;
    this.dimension = options.dimension;
    this.metric = options.metric;
    this.collectionMetadata = options.metadata;
    this.vectorCache = new Map();
  }

  private get tableName(): string {
    return `vectors_${this.name.replace(/[^a-zA-Z0-9_]/g, "_")}`;
  }

  private ensureCacheLoaded(): void {
    if (this.cacheLoaded) return;

    const rows = this.db
      .query<{ id: string; embedding: Buffer; metadata: string }, []>(
        `SELECT id, embedding, metadata FROM ${this.tableName}`
      )
      .all();

    for (const row of rows) {
      this.vectorCache.set(row.id, {
        embedding: bufferToEmbedding(row.embedding),
        metadata: JSON.parse(row.metadata),
      });
    }

    this.cacheLoaded = true;
  }

  async info(): Promise<CollectionInfo> {
    const countResult = this.db
      .query<{ count: number }, []>(`SELECT COUNT(*) as count FROM ${this.tableName}`)
      .get();

    const metaResult = this.db
      .query<{ created_at: number; updated_at: number }, [string]>(
        "SELECT created_at, updated_at FROM _collections WHERE name = ?"
      )
      .get(this.name);

    return {
      name: this.name,
      count: countResult?.count ?? 0,
      dimension: this.dimension,
      metric: this.metric,
      createdAt: metaResult?.created_at ?? Date.now(),
      updatedAt: metaResult?.updated_at ?? Date.now(),
      metadata: this.collectionMetadata,
    };
  }

  async add(records: VectorRecord[]): Promise<void> {
    const stmt = this.db.prepare(`
      INSERT OR REPLACE INTO ${this.tableName} (id, embedding, metadata, document, created_at)
      VALUES (?, ?, ?, ?, ?)
    `);

    const insertMany = this.db.transaction((items: VectorRecord[]) => {
      for (const record of items) {
        if (record.embedding.length !== this.dimension) {
          throw new Error(
            `Embedding dimension mismatch: expected ${this.dimension}, got ${record.embedding.length}`
          );
        }

        stmt.run(
          record.id,
          embeddingToBuffer(record.embedding),
          JSON.stringify(record.metadata),
          record.document ?? null,
          record.createdAt
        );

        // Update cache
        this.vectorCache.set(record.id, {
          embedding: record.embedding,
          metadata: record.metadata,
        });
      }
    });

    insertMany(records);

    // Update collection metadata
    this.db
      .query("UPDATE _collections SET updated_at = ? WHERE name = ?")
      .run(Date.now(), this.name);
  }

  async addOne(record: VectorRecord): Promise<void> {
    await this.add([record]);
  }

  async update(records: Array<{ id: string } & Partial<VectorRecord>>): Promise<void> {
    for (const record of records) {
      const existing = await this.get([record.id]);
      if (existing.length === 0) continue;

      const current = existing[0];
      if (!current) continue;

      const updated: VectorRecord = {
        id: record.id,
        embedding: record.embedding ?? current.embedding,
        metadata: { ...current.metadata, ...record.metadata },
        document: record.document ?? current.document,
        createdAt: current.createdAt,
      };

      await this.add([updated]);
    }
  }

  async delete(ids: string[]): Promise<void> {
    const placeholders = ids.map(() => "?").join(", ");
    this.db.query(`DELETE FROM ${this.tableName} WHERE id IN (${placeholders})`).run(...ids);

    // Update cache
    for (const id of ids) {
      this.vectorCache.delete(id);
    }

    // Update collection metadata
    this.db
      .query("UPDATE _collections SET updated_at = ? WHERE name = ?")
      .run(Date.now(), this.name);
  }

  async get(ids: string[]): Promise<VectorRecord[]> {
    const placeholders = ids.map(() => "?").join(", ");
    const rows = this.db
      .query<
        {
          id: string;
          embedding: Buffer;
          metadata: string;
          document: string | null;
          created_at: number;
        },
        string[]
      >(`SELECT * FROM ${this.tableName} WHERE id IN (${placeholders})`)
      .all(...ids);

    return rows.map((row) => ({
      id: row.id,
      embedding: bufferToEmbedding(row.embedding),
      metadata: JSON.parse(row.metadata),
      document: row.document ?? undefined,
      createdAt: row.created_at,
    }));
  }

  async search(
    embedding: number[],
    options: VectorSearchOptions = {}
  ): Promise<VectorSearchResult[]> {
    const limit = options.limit ?? 10;
    const minScore = options.minScore ?? 0;
    const includeVectors = options.includeVectors ?? false;
    const includeDocuments = options.includeDocuments ?? true;

    // Ensure cache is loaded
    this.ensureCacheLoaded();

    // Calculate similarity for all vectors
    const scores: Array<{ id: string; score: number }> = [];

    for (const [id, cached] of this.vectorCache.entries()) {
      // Apply metadata filter if provided
      if (options.filter && !matchesFilter(cached.metadata, options.filter)) {
        continue;
      }

      const score = this.calculateSimilarity(embedding, cached.embedding);
      if (score >= minScore) {
        scores.push({ id, score });
      }
    }

    // Sort by score descending
    scores.sort((a, b) => b.score - a.score);

    // Take top N
    const topIds = scores.slice(0, limit).map((s) => s.id);
    if (topIds.length === 0) return [];

    // Fetch full records
    const records = await this.get(topIds);
    const recordMap = new Map(records.map((r) => [r.id, r]));

    // Build results in score order
    const results: VectorSearchResult[] = [];
    for (const { id, score } of scores.slice(0, limit)) {
      const record = recordMap.get(id);
      if (!record) continue;

      results.push({
        record: {
          ...record,
          embedding: includeVectors ? record.embedding : [],
          document: includeDocuments ? record.document : undefined,
        },
        score,
      });
    }

    return results;
  }

  async count(filter?: MetadataFilter): Promise<number> {
    if (!filter) {
      const result = this.db
        .query<{ count: number }, []>(`SELECT COUNT(*) as count FROM ${this.tableName}`)
        .get();
      return result?.count ?? 0;
    }

    // With filter, we need to check each record
    this.ensureCacheLoaded();
    let count = 0;
    for (const cached of this.vectorCache.values()) {
      if (matchesFilter(cached.metadata, filter)) {
        count++;
      }
    }
    return count;
  }

  async clear(): Promise<void> {
    this.db.query(`DELETE FROM ${this.tableName}`).run();
    this.vectorCache.clear();
    this.db
      .query("UPDATE _collections SET updated_at = ? WHERE name = ?")
      .run(Date.now(), this.name);
  }

  private calculateSimilarity(a: number[], b: number[]): number {
    switch (this.metric) {
      case "cosine":
        return cosineSimilarity(a, b);
      case "euclidean":
        // Convert distance to similarity (higher = more similar)
        return 1 / (1 + euclideanDistance(a, b));
      case "dot_product":
        return dotProduct(a, b);
      default:
        return cosineSimilarity(a, b);
    }
  }
}

// =============================================================================
// SQLite Vector Database
// =============================================================================

const SCHEMA = `
  -- Collection metadata
  CREATE TABLE IF NOT EXISTS _collections (
    name TEXT PRIMARY KEY,
    dimension INTEGER NOT NULL,
    metric TEXT NOT NULL DEFAULT 'cosine',
    metadata TEXT NOT NULL DEFAULT '{}',
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );
`;

/**
 * Create a SQLite vector database
 */
export function createSQLiteVectorDB(config: SQLiteVectorConfig): VectorDatabase {
  const { path, walMode = true } = config;

  // Ensure directory exists (skip for in-memory or current directory)
  const dir = dirname(path);
  if (dir && dir !== "." && dir !== ".." && !existsSync(dir)) {
    mkdirSync(dir, { recursive: true });
  }

  let db: Database | null = null;
  const collections = new Map<string, SQLiteVectorCollection>();

  function ensureConnected(): Database {
    if (!db) {
      throw new Error("Database not connected");
    }
    return db;
  }

  return {
    type: "sqlite",

    isConnected(): boolean {
      return db !== null;
    },

    async connect(): Promise<void> {
      if (db) return;

      db = new Database(path, { create: true });
      db.exec("PRAGMA foreign_keys = ON;");
      if (walMode) {
        db.exec("PRAGMA journal_mode = WAL;");
      }
      db.exec(SCHEMA);
    },

    async disconnect(): Promise<void> {
      if (db) {
        db.close();
        db = null;
        collections.clear();
      }
    },

    async listCollections(): Promise<string[]> {
      const database = ensureConnected();
      const rows = database
        .query<{ name: string }, []>("SELECT name FROM _collections ORDER BY name")
        .all();
      return rows.map((r) => r.name);
    },

    async getCollection(name: string, options?: CollectionOptions): Promise<VectorCollection> {
      const database = ensureConnected();

      // Check if already cached
      const cached = collections.get(name);
      if (cached) return cached;

      // Check if exists in database
      const existing = database
        .query<{ dimension: number; metric: string; metadata: string }, [string]>(
          "SELECT dimension, metric, metadata FROM _collections WHERE name = ?"
        )
        .get(name);

      if (existing) {
        // Create collection instance from existing
        const collection = new SQLiteVectorCollection({
          db: database,
          name,
          dimension: existing.dimension,
          metric: existing.metric as DistanceMetric,
          metadata: JSON.parse(existing.metadata),
        });
        collections.set(name, collection);
        return collection;
      }

      // Create new collection
      if (!options?.dimension) {
        throw new Error(`Collection "${name}" does not exist and no dimension provided`);
      }

      const now = Date.now();
      const metric = options.metric ?? "cosine";
      const metadata = options.metadata ?? {};

      // Create collection metadata
      database
        .query(
          `INSERT INTO _collections (name, dimension, metric, metadata, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?)`
        )
        .run(name, options.dimension, metric, JSON.stringify(metadata), now, now);

      // Create collection table
      const tableName = `vectors_${name.replace(/[^a-zA-Z0-9_]/g, "_")}`;
      database.exec(`
        CREATE TABLE IF NOT EXISTS ${tableName} (
          id TEXT PRIMARY KEY,
          embedding BLOB NOT NULL,
          metadata TEXT NOT NULL DEFAULT '{}',
          document TEXT,
          created_at INTEGER NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_${tableName}_created ON ${tableName}(created_at);
      `);

      const collection = new SQLiteVectorCollection({
        db: database,
        name,
        dimension: options.dimension,
        metric,
        metadata,
      });
      collections.set(name, collection);
      return collection;
    },

    async hasCollection(name: string): Promise<boolean> {
      const database = ensureConnected();
      const result = database
        .query<{ count: number }, [string]>(
          "SELECT COUNT(*) as count FROM _collections WHERE name = ?"
        )
        .get(name);
      return (result?.count ?? 0) > 0;
    },

    async deleteCollection(name: string): Promise<boolean> {
      const database = ensureConnected();

      const exists = await this.hasCollection(name);
      if (!exists) return false;

      const tableName = `vectors_${name.replace(/[^a-zA-Z0-9_]/g, "_")}`;
      database.exec(`DROP TABLE IF EXISTS ${tableName}`);
      database.query("DELETE FROM _collections WHERE name = ?").run(name);
      collections.delete(name);

      return true;
    },

    async info(): Promise<DatabaseInfo> {
      const database = ensureConnected();

      const collectionCount = database
        .query<{ count: number }, []>("SELECT COUNT(*) as count FROM _collections")
        .get();

      // Count total vectors across all collections
      let totalVectors = 0;
      const collectionNames = await this.listCollections();
      for (const name of collectionNames) {
        const collection = await this.getCollection(name);
        totalVectors += await collection.count();
      }

      return {
        type: "sqlite",
        version: "1.0.0",
        collections: collectionCount?.count ?? 0,
        totalVectors,
        connected: true,
      };
    },
  };
}

// =============================================================================
// Helper Functions
// =============================================================================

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
function bufferToEmbedding(buffer: Buffer | Uint8Array): number[] {
  // Bun SQLite returns Uint8Array, convert to Buffer if needed
  const buf = buffer instanceof Buffer ? buffer : Buffer.from(buffer);
  const embedding: number[] = [];
  for (let i = 0; i < buf.length; i += 4) {
    embedding.push(buf.readFloatLE(i));
  }
  return embedding;
}

// Re-export generateVectorId for convenience
export { generateVectorId };
