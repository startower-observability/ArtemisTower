/**
 * ChromaDB Vector Database Adapter
 *
 * Connects to a ChromaDB server for vector storage and retrieval.
 * ChromaDB is an open-source embedding database.
 *
 * @see https://www.trychroma.com/
 */

import type {
  ChromaDBConfig,
  CollectionInfo,
  CollectionOptions,
  DatabaseInfo,
  DistanceMetric,
  MetadataFilter,
  VectorCollection,
  VectorDatabase,
  VectorRecord,
  VectorSearchOptions,
  VectorSearchResult,
} from "./types.js";
import { generateVectorId, matchesFilter } from "./types.js";

// =============================================================================
// ChromaDB Types (from their API)
// =============================================================================

interface ChromaCollection {
  id: string;
  name: string;
  metadata: Record<string, unknown> | null;
}

interface ChromaQueryResult {
  ids: string[][];
  embeddings: number[][][] | null;
  documents: (string | null)[][] | null;
  metadatas: (Record<string, unknown> | null)[][] | null;
  distances: number[][] | null;
}

interface ChromaGetResult {
  ids: string[];
  embeddings: number[][] | null;
  documents: (string | null)[] | null;
  metadatas: (Record<string, unknown> | null)[] | null;
}

// =============================================================================
// ChromaDB Collection
// =============================================================================

class ChromaDBCollection implements VectorCollection {
  readonly name: string;
  private readonly baseUrl: string;
  private readonly headers: Record<string, string>;
  private readonly dimension: number;
  private readonly metric: DistanceMetric;
  private readonly collectionId: string;

  constructor(options: {
    name: string;
    baseUrl: string;
    headers: Record<string, string>;
    dimension: number;
    metric: DistanceMetric;
    collectionId: string;
  }) {
    this.name = options.name;
    this.baseUrl = options.baseUrl;
    this.headers = options.headers;
    this.dimension = options.dimension;
    this.metric = options.metric;
    this.collectionId = options.collectionId;
  }

  private async request<T>(
    path: string,
    options: { method?: string; body?: unknown } = {}
  ): Promise<T> {
    const response = await fetch(`${this.baseUrl}${path}`, {
      method: options.method ?? "GET",
      headers: {
        "Content-Type": "application/json",
        ...this.headers,
      },
      body: options.body ? JSON.stringify(options.body) : undefined,
    });

    if (!response.ok) {
      const error = await response.text();
      throw new Error(`ChromaDB error: ${response.status} ${error}`);
    }

    return response.json() as Promise<T>;
  }

  async info(): Promise<CollectionInfo> {
    const count = await this.count();

    return {
      name: this.name,
      count,
      dimension: this.dimension,
      metric: this.metric,
      createdAt: Date.now(), // ChromaDB doesn't expose this
      updatedAt: Date.now(),
      metadata: {},
    };
  }

  async add(records: VectorRecord[]): Promise<void> {
    if (records.length === 0) return;

    await this.request(`/api/v1/collections/${this.collectionId}/add`, {
      method: "POST",
      body: {
        ids: records.map((r) => r.id),
        embeddings: records.map((r) => r.embedding),
        metadatas: records.map((r) => ({
          ...r.metadata,
          _createdAt: r.createdAt,
        })),
        documents: records.map((r) => r.document ?? null),
      },
    });
  }

  async addOne(record: VectorRecord): Promise<void> {
    await this.add([record]);
  }

  async update(records: Array<{ id: string } & Partial<VectorRecord>>): Promise<void> {
    if (records.length === 0) return;

    // ChromaDB uses upsert for updates
    const existingIds = records.map((r) => r.id);
    const existing = await this.get(existingIds);
    const existingMap = new Map(existing.map((r) => [r.id, r]));

    const updates: VectorRecord[] = [];
    for (const record of records) {
      const current = existingMap.get(record.id);
      if (!current) continue;

      updates.push({
        id: record.id,
        embedding: record.embedding ?? current.embedding,
        metadata: { ...current.metadata, ...record.metadata },
        document: record.document ?? current.document,
        createdAt: current.createdAt,
      });
    }

    if (updates.length > 0) {
      await this.request(`/api/v1/collections/${this.collectionId}/update`, {
        method: "POST",
        body: {
          ids: updates.map((r) => r.id),
          embeddings: updates.map((r) => r.embedding),
          metadatas: updates.map((r) => ({
            ...r.metadata,
            _createdAt: r.createdAt,
          })),
          documents: updates.map((r) => r.document ?? null),
        },
      });
    }
  }

  async delete(ids: string[]): Promise<void> {
    if (ids.length === 0) return;

    await this.request(`/api/v1/collections/${this.collectionId}/delete`, {
      method: "POST",
      body: { ids },
    });
  }

  async get(ids: string[]): Promise<VectorRecord[]> {
    if (ids.length === 0) return [];

    const result = await this.request<ChromaGetResult>(
      `/api/v1/collections/${this.collectionId}/get`,
      {
        method: "POST",
        body: {
          ids,
          include: ["embeddings", "metadatas", "documents"],
        },
      }
    );

    return result.ids.map((id, i) => ({
      id,
      embedding: result.embeddings?.[i] ?? [],
      metadata: (result.metadatas?.[i] ?? {}) as Record<string, unknown>,
      document: result.documents?.[i] ?? undefined,
      createdAt: (result.metadatas?.[i]?._createdAt as number) ?? Date.now(),
    }));
  }

  async search(
    embedding: number[],
    options: VectorSearchOptions = {}
  ): Promise<VectorSearchResult[]> {
    const limit = options.limit ?? 10;
    const includeVectors = options.includeVectors ?? false;
    const includeDocuments = options.includeDocuments ?? true;

    // Build where filter for ChromaDB
    const where = options.filter ? this.buildWhereFilter(options.filter) : undefined;

    const include: string[] = ["metadatas", "distances"];
    if (includeVectors) include.push("embeddings");
    if (includeDocuments) include.push("documents");

    const result = await this.request<ChromaQueryResult>(
      `/api/v1/collections/${this.collectionId}/query`,
      {
        method: "POST",
        body: {
          query_embeddings: [embedding],
          n_results: limit,
          include,
          where,
        },
      }
    );

    // ChromaDB returns nested arrays (one per query)
    const ids = result.ids[0] ?? [];
    const embeddings = result.embeddings?.[0] ?? [];
    const documents = result.documents?.[0] ?? [];
    const metadatas = result.metadatas?.[0] ?? [];
    const distances = result.distances?.[0] ?? [];

    const results: VectorSearchResult[] = [];

    for (let i = 0; i < ids.length; i++) {
      const id = ids[i];
      if (!id) continue;

      const metadata = (metadatas[i] ?? {}) as Record<string, unknown>;
      const distance = distances[i] ?? 0;

      // Convert distance to similarity score (ChromaDB returns distances)
      const score = this.distanceToScore(distance);

      // Apply min score filter
      if (options.minScore !== undefined && score < options.minScore) {
        continue;
      }

      // Apply local metadata filter for complex filters ChromaDB doesn't support
      if (options.filter && !matchesFilter(metadata, options.filter)) {
        continue;
      }

      results.push({
        record: {
          id,
          embedding: embeddings[i] ?? [],
          metadata,
          document: documents[i] ?? undefined,
          createdAt: (metadata._createdAt as number) ?? Date.now(),
        },
        score,
        distance,
      });
    }

    return results;
  }

  async count(filter?: MetadataFilter): Promise<number> {
    const result = await this.request<{ count: number }>(
      `/api/v1/collections/${this.collectionId}/count`,
      { method: "GET" }
    );

    if (!filter) {
      return result.count;
    }

    // ChromaDB doesn't support filtered count, so we need to fetch and filter
    // This is inefficient but necessary for filtered counts
    const allResult = await this.request<ChromaGetResult>(
      `/api/v1/collections/${this.collectionId}/get`,
      {
        method: "POST",
        body: { include: ["metadatas"] },
      }
    );

    return (
      allResult.metadatas?.filter((m) => m && matchesFilter(m as Record<string, unknown>, filter))
        .length ?? 0
    );
  }

  async clear(): Promise<void> {
    // Get all IDs and delete them
    const result = await this.request<ChromaGetResult>(
      `/api/v1/collections/${this.collectionId}/get`,
      {
        method: "POST",
        body: { include: [] },
      }
    );

    if (result.ids.length > 0) {
      await this.delete(result.ids);
    }
  }

  private distanceToScore(distance: number): number {
    switch (this.metric) {
      case "cosine":
        // ChromaDB returns cosine distance (1 - similarity)
        return Math.max(0, 1 - distance);
      case "euclidean":
        // L2 distance, convert to 0-1 range
        return 1 / (1 + distance);
      case "dot_product":
        // Inner product, normalize
        return (distance + 1) / 2;
      default:
        return Math.max(0, 1 - distance);
    }
  }

  private buildWhereFilter(filter: MetadataFilter): Record<string, unknown> | undefined {
    switch (filter.type) {
      case "eq":
        return { [filter.field]: { $eq: filter.value } };
      case "ne":
        return { [filter.field]: { $ne: filter.value } };
      case "gt":
        return { [filter.field]: { $gt: filter.value } };
      case "gte":
        return { [filter.field]: { $gte: filter.value } };
      case "lt":
        return { [filter.field]: { $lt: filter.value } };
      case "lte":
        return { [filter.field]: { $lte: filter.value } };
      case "in":
        return { [filter.field]: { $in: filter.values } };
      case "and":
        return { $and: filter.filters.map((f) => this.buildWhereFilter(f)).filter(Boolean) };
      case "or":
        return { $or: filter.filters.map((f) => this.buildWhereFilter(f)).filter(Boolean) };
      case "contains":
        // ChromaDB doesn't support contains, filter locally
        return undefined;
      default:
        return undefined;
    }
  }
}

// =============================================================================
// ChromaDB Vector Database
// =============================================================================

/**
 * Create a ChromaDB vector database client
 */
export function createChromaDB(config: ChromaDBConfig): VectorDatabase {
  const baseUrl = config.url.replace(/\/$/, "");
  const headers: Record<string, string> = {};

  if (config.apiKey) {
    headers.Authorization = `Bearer ${config.apiKey}`;
  }

  let connected = false;
  const collections = new Map<string, ChromaDBCollection>();

  async function request<T>(
    path: string,
    options: { method?: string; body?: unknown } = {}
  ): Promise<T> {
    const response = await fetch(`${baseUrl}${path}`, {
      method: options.method ?? "GET",
      headers: {
        "Content-Type": "application/json",
        ...headers,
      },
      body: options.body ? JSON.stringify(options.body) : undefined,
    });

    if (!response.ok) {
      const error = await response.text();
      throw new Error(`ChromaDB error: ${response.status} ${error}`);
    }

    return response.json() as Promise<T>;
  }

  // Map our distance metric to ChromaDB's
  function toChromaMetric(metric: DistanceMetric): string {
    switch (metric) {
      case "cosine":
        return "cosine";
      case "euclidean":
        return "l2";
      case "dot_product":
        return "ip";
      default:
        return "cosine";
    }
  }

  return {
    type: "chromadb",

    isConnected(): boolean {
      return connected;
    },

    async connect(): Promise<void> {
      if (connected) return;

      // Test connection by getting heartbeat
      try {
        await request("/api/v1/heartbeat");
        connected = true;
      } catch (error) {
        throw new Error(`Failed to connect to ChromaDB: ${error}`);
      }
    },

    async disconnect(): Promise<void> {
      connected = false;
      collections.clear();
    },

    async listCollections(): Promise<string[]> {
      const result = await request<ChromaCollection[]>("/api/v1/collections");
      return result.map((c) => c.name);
    },

    async getCollection(name: string, options?: CollectionOptions): Promise<VectorCollection> {
      // Check cache
      const cached = collections.get(name);
      if (cached) return cached;

      // Check if exists
      try {
        const existing = await request<ChromaCollection>(`/api/v1/collections/${name}`);
        const dimension = options?.dimension ?? 1536;
        const metric = options?.metric ?? "cosine";

        const collection = new ChromaDBCollection({
          name: existing.name,
          baseUrl,
          headers,
          dimension,
          metric,
          collectionId: existing.id,
        });
        collections.set(name, collection);
        return collection;
      } catch {
        // Collection doesn't exist, create it
        if (!options?.dimension) {
          throw new Error(`Collection "${name}" does not exist and no dimension provided`);
        }

        const metric = options.metric ?? "cosine";
        const result = await request<ChromaCollection>("/api/v1/collections", {
          method: "POST",
          body: {
            name,
            metadata: {
              ...options.metadata,
              "hnsw:space": toChromaMetric(metric),
            },
          },
        });

        const collection = new ChromaDBCollection({
          name,
          baseUrl,
          headers,
          dimension: options.dimension,
          metric,
          collectionId: result.id,
        });
        collections.set(name, collection);
        return collection;
      }
    },

    async hasCollection(name: string): Promise<boolean> {
      try {
        await request(`/api/v1/collections/${name}`);
        return true;
      } catch {
        return false;
      }
    },

    async deleteCollection(name: string): Promise<boolean> {
      try {
        await request(`/api/v1/collections/${name}`, { method: "DELETE" });
        collections.delete(name);
        return true;
      } catch {
        return false;
      }
    },

    async info(): Promise<DatabaseInfo> {
      const collectionList = await this.listCollections();
      let totalVectors = 0;

      for (const name of collectionList) {
        try {
          const collection = await this.getCollection(name);
          totalVectors += await collection.count();
        } catch {
          // Ignore errors for individual collections
        }
      }

      // Get version
      let version = "unknown";
      try {
        const versionResult = await request<{ version: string }>("/api/v1/version");
        version = versionResult.version;
      } catch {
        // Ignore
      }

      return {
        type: "chromadb",
        version,
        collections: collectionList.length,
        totalVectors,
        connected,
      };
    },
  };
}

// Re-export for convenience
export { generateVectorId };
