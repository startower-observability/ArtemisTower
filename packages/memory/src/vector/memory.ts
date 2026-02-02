/**
 * In-Memory Vector Database Adapter
 *
 * Stores vectors in memory. Useful for testing and development.
 * All data is lost when the process exits.
 */

import type {
  CollectionInfo,
  CollectionOptions,
  DatabaseInfo,
  DistanceMetric,
  MemoryVectorConfig,
  MetadataFilter,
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
// Memory Collection
// =============================================================================

class MemoryCollection implements VectorCollection {
  readonly name: string;
  private readonly dimension: number;
  private readonly metric: DistanceMetric;
  private readonly records: Map<string, VectorRecord>;
  private readonly createdAt: number;
  private updatedAt: number;
  private readonly metadata: Record<string, unknown>;

  constructor(options: {
    name: string;
    dimension: number;
    metric: DistanceMetric;
    metadata?: Record<string, unknown> | undefined;
  }) {
    this.name = options.name;
    this.dimension = options.dimension;
    this.metric = options.metric;
    this.metadata = options.metadata ?? {};
    this.records = new Map();
    this.createdAt = Date.now();
    this.updatedAt = Date.now();
  }

  async info(): Promise<CollectionInfo> {
    return {
      name: this.name,
      count: this.records.size,
      dimension: this.dimension,
      metric: this.metric,
      createdAt: this.createdAt,
      updatedAt: this.updatedAt,
      metadata: { ...this.metadata },
    };
  }

  async add(records: VectorRecord[]): Promise<void> {
    for (const record of records) {
      this.records.set(record.id, { ...record });
    }
    this.updatedAt = Date.now();
  }

  async addOne(record: VectorRecord): Promise<void> {
    await this.add([record]);
  }

  async update(records: Array<{ id: string } & Partial<VectorRecord>>): Promise<void> {
    for (const record of records) {
      const existing = this.records.get(record.id);
      if (!existing) continue;

      this.records.set(record.id, {
        id: record.id,
        embedding: record.embedding ?? existing.embedding,
        metadata: { ...existing.metadata, ...record.metadata },
        document: record.document ?? existing.document,
        createdAt: existing.createdAt,
      });
    }
    this.updatedAt = Date.now();
  }

  async delete(ids: string[]): Promise<void> {
    for (const id of ids) {
      this.records.delete(id);
    }
    this.updatedAt = Date.now();
  }

  async get(ids: string[]): Promise<VectorRecord[]> {
    const results: VectorRecord[] = [];
    for (const id of ids) {
      const record = this.records.get(id);
      if (record) {
        results.push({ ...record });
      }
    }
    return results;
  }

  async search(
    embedding: number[],
    options: VectorSearchOptions = {}
  ): Promise<VectorSearchResult[]> {
    const limit = options.limit ?? 10;
    const minScore = options.minScore ?? 0;
    const includeVectors = options.includeVectors ?? false;

    const results: VectorSearchResult[] = [];

    for (const record of this.records.values()) {
      // Apply metadata filter
      if (options.filter && !matchesFilter(record.metadata, options.filter)) {
        continue;
      }

      // Calculate similarity/distance
      const { score, distance } = this.calculateScore(embedding, record.embedding);

      // Apply min score filter
      if (score < minScore) {
        continue;
      }

      results.push({
        record: {
          id: record.id,
          embedding: includeVectors ? [...record.embedding] : [],
          metadata: { ...record.metadata },
          document: record.document,
          createdAt: record.createdAt,
        },
        score,
        distance,
      });
    }

    // Sort by score (descending) and limit
    results.sort((a, b) => b.score - a.score);
    return results.slice(0, limit);
  }

  async count(filter?: MetadataFilter): Promise<number> {
    if (!filter) {
      return this.records.size;
    }

    let count = 0;
    for (const record of this.records.values()) {
      if (matchesFilter(record.metadata, filter)) {
        count++;
      }
    }
    return count;
  }

  async clear(): Promise<void> {
    this.records.clear();
    this.updatedAt = Date.now();
  }

  private calculateScore(a: number[], b: number[]): { score: number; distance: number } {
    switch (this.metric) {
      case "cosine": {
        const similarity = cosineSimilarity(a, b);
        return {
          score: (similarity + 1) / 2, // Normalize to 0-1
          distance: 1 - similarity,
        };
      }
      case "euclidean": {
        const dist = euclideanDistance(a, b);
        return {
          score: 1 / (1 + dist), // Convert to 0-1 range
          distance: dist,
        };
      }
      case "dot_product": {
        const dot = dotProduct(a, b);
        return {
          score: (dot + 1) / 2, // Normalize to 0-1
          distance: -dot, // Negative because higher dot = more similar
        };
      }
      default:
        return { score: 0, distance: 1 };
    }
  }
}

// =============================================================================
// Memory Vector Database
// =============================================================================

/**
 * Create an in-memory vector database
 */
export function createMemoryVectorDB(
  config: MemoryVectorConfig = { type: "memory" }
): VectorDatabase {
  const collections = new Map<string, MemoryCollection>();
  const maxVectors = config.maxVectors ?? Number.POSITIVE_INFINITY;
  let connected = true;

  return {
    type: "memory",

    isConnected(): boolean {
      return connected;
    },

    async connect(): Promise<void> {
      connected = true;
    },

    async disconnect(): Promise<void> {
      connected = false;
    },

    async listCollections(): Promise<string[]> {
      return Array.from(collections.keys());
    },

    async getCollection(name: string, options?: CollectionOptions): Promise<VectorCollection> {
      // Check if exists
      const existing = collections.get(name);
      if (existing) return existing;

      // Create new collection
      if (!options?.dimension) {
        throw new Error(`Collection "${name}" does not exist and no dimension provided`);
      }

      // Check max vectors limit (approximate - per-collection basis)
      if (collections.size >= maxVectors) {
        throw new Error(`Maximum number of collections (${maxVectors}) reached`);
      }

      const collection = new MemoryCollection({
        name,
        dimension: options.dimension,
        metric: options.metric ?? "cosine",
        metadata: options.metadata,
      });

      collections.set(name, collection);
      return collection;
    },

    async hasCollection(name: string): Promise<boolean> {
      return collections.has(name);
    },

    async deleteCollection(name: string): Promise<boolean> {
      return collections.delete(name);
    },

    async info(): Promise<DatabaseInfo> {
      let totalVectors = 0;
      for (const collection of collections.values()) {
        totalVectors += await collection.count();
      }

      return {
        type: "memory",
        version: "1.0.0",
        collections: collections.size,
        totalVectors,
        connected,
      };
    },
  };
}

// Re-export for convenience
export { generateVectorId };
