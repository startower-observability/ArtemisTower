/**
 * Vector Database Types and Interfaces
 *
 * Abstraction layer for vector database operations.
 * Supports multiple backends: SQLite (local), ChromaDB, Qdrant
 */

import { z } from "zod";

// =============================================================================
// Core Types
// =============================================================================

/**
 * A vector embedding with associated metadata
 */
export interface VectorRecord {
  /** Unique identifier */
  id: string;
  /** The vector embedding */
  embedding: number[];
  /** Associated metadata */
  metadata: Record<string, unknown>;
  /** Optional document/content text */
  document?: string | undefined;
  /** Creation timestamp */
  createdAt: number;
}

/**
 * Result of a vector similarity search
 */
export interface VectorSearchResult {
  /** The matching record */
  record: VectorRecord;
  /** Similarity score (0-1, higher is more similar) */
  score: number;
  /** Distance (lower is more similar, optional) */
  distance?: number | undefined;
}

/**
 * Search options
 */
export interface VectorSearchOptions {
  /** Maximum number of results */
  limit?: number | undefined;
  /** Minimum similarity score threshold */
  minScore?: number | undefined;
  /** Filter by metadata */
  filter?: MetadataFilter | undefined;
  /** Include vectors in results */
  includeVectors?: boolean | undefined;
  /** Include documents in results */
  includeDocuments?: boolean | undefined;
}

/**
 * Metadata filter for search
 */
export type MetadataFilter =
  | { type: "eq"; field: string; value: unknown }
  | { type: "ne"; field: string; value: unknown }
  | { type: "gt"; field: string; value: number }
  | { type: "gte"; field: string; value: number }
  | { type: "lt"; field: string; value: number }
  | { type: "lte"; field: string; value: number }
  | { type: "in"; field: string; values: unknown[] }
  | { type: "contains"; field: string; value: string }
  | { type: "and"; filters: MetadataFilter[] }
  | { type: "or"; filters: MetadataFilter[] };

/**
 * Collection information
 */
export interface CollectionInfo {
  /** Collection name */
  name: string;
  /** Number of vectors */
  count: number;
  /** Embedding dimension */
  dimension: number;
  /** Distance metric used */
  metric: DistanceMetric;
  /** Creation timestamp */
  createdAt: number;
  /** Last modified timestamp */
  updatedAt: number;
  /** Additional metadata */
  metadata: Record<string, unknown>;
}

/**
 * Distance/similarity metrics
 */
export type DistanceMetric = "cosine" | "euclidean" | "dot_product";

// =============================================================================
// Vector Database Interface
// =============================================================================

/**
 * Collection options for creation
 */
export interface CollectionOptions {
  /** Embedding dimension (required) */
  dimension: number;
  /** Distance metric (default: cosine) */
  metric?: DistanceMetric | undefined;
  /** Collection metadata */
  metadata?: Record<string, unknown> | undefined;
}

/**
 * Vector collection interface
 */
export interface VectorCollection {
  /** Collection name */
  readonly name: string;

  /** Get collection info */
  info(): Promise<CollectionInfo>;

  /** Add vectors to the collection */
  add(records: VectorRecord[]): Promise<void>;

  /** Add a single vector */
  addOne(record: VectorRecord): Promise<void>;

  /** Update vectors by ID */
  update(records: Array<{ id: string } & Partial<VectorRecord>>): Promise<void>;

  /** Delete vectors by ID */
  delete(ids: string[]): Promise<void>;

  /** Get vectors by ID */
  get(ids: string[]): Promise<VectorRecord[]>;

  /** Search for similar vectors */
  search(embedding: number[], options?: VectorSearchOptions): Promise<VectorSearchResult[]>;

  /** Search by document text (requires embedding function) */
  searchByText?(text: string, options?: VectorSearchOptions): Promise<VectorSearchResult[]>;

  /** Count vectors matching filter */
  count(filter?: MetadataFilter): Promise<number>;

  /** Clear all vectors */
  clear(): Promise<void>;
}

/**
 * Vector database client interface
 */
export interface VectorDatabase {
  /** Database type identifier */
  readonly type: VectorDatabaseType;

  /** Check if connected */
  isConnected(): boolean;

  /** Connect to the database */
  connect(): Promise<void>;

  /** Disconnect from the database */
  disconnect(): Promise<void>;

  /** List all collections */
  listCollections(): Promise<string[]>;

  /** Get or create a collection */
  getCollection(name: string, options?: CollectionOptions): Promise<VectorCollection>;

  /** Check if a collection exists */
  hasCollection(name: string): Promise<boolean>;

  /** Delete a collection */
  deleteCollection(name: string): Promise<boolean>;

  /** Get database info/stats */
  info(): Promise<DatabaseInfo>;
}

/**
 * Supported vector database types
 */
export type VectorDatabaseType = "sqlite" | "chromadb" | "qdrant" | "memory";

/**
 * Database information
 */
export interface DatabaseInfo {
  type: VectorDatabaseType;
  version: string;
  collections: number;
  totalVectors: number;
  connected: boolean;
}

// =============================================================================
// Configuration
// =============================================================================

/**
 * SQLite vector database configuration
 */
export interface SQLiteVectorConfig {
  type: "sqlite";
  /** Database file path */
  path: string;
  /** Enable WAL mode (default: true) */
  walMode?: boolean | undefined;
}

/**
 * ChromaDB configuration
 */
export interface ChromaDBConfig {
  type: "chromadb";
  /** ChromaDB server URL */
  url: string;
  /** API key (optional) */
  apiKey?: string | undefined;
  /** Tenant ID (optional) */
  tenant?: string | undefined;
  /** Database name (optional) */
  database?: string | undefined;
}

/**
 * Qdrant configuration
 */
export interface QdrantConfig {
  type: "qdrant";
  /** Qdrant server URL */
  url: string;
  /** API key (optional) */
  apiKey?: string | undefined;
  /** gRPC port (optional) */
  grpcPort?: number | undefined;
  /** Use HTTPS */
  https?: boolean | undefined;
}

/**
 * In-memory vector database configuration (for testing)
 */
export interface MemoryVectorConfig {
  type: "memory";
  /** Maximum vectors to store */
  maxVectors?: number | undefined;
}

/**
 * Union of all vector database configurations
 */
export type VectorDatabaseConfig =
  | SQLiteVectorConfig
  | ChromaDBConfig
  | QdrantConfig
  | MemoryVectorConfig;

// =============================================================================
// Zod Schemas for Validation
// =============================================================================

export const DistanceMetricSchema = z.enum(["cosine", "euclidean", "dot_product"]);

export const VectorRecordSchema = z.object({
  id: z.string().min(1),
  embedding: z.array(z.number()),
  metadata: z.record(z.string(), z.unknown()),
  document: z.string().optional(),
  createdAt: z.number(),
});

export const VectorSearchOptionsSchema = z.object({
  limit: z.number().int().positive().optional(),
  minScore: z.number().min(0).max(1).optional(),
  includeVectors: z.boolean().optional(),
  includeDocuments: z.boolean().optional(),
});

export const SQLiteVectorConfigSchema = z.object({
  type: z.literal("sqlite"),
  path: z.string().min(1),
  walMode: z.boolean().optional(),
});

export const ChromaDBConfigSchema = z.object({
  type: z.literal("chromadb"),
  url: z.string().url(),
  apiKey: z.string().optional(),
  tenant: z.string().optional(),
  database: z.string().optional(),
});

export const QdrantConfigSchema = z.object({
  type: z.literal("qdrant"),
  url: z.string().url(),
  apiKey: z.string().optional(),
  grpcPort: z.number().int().positive().optional(),
  https: z.boolean().optional(),
});

export const MemoryVectorConfigSchema = z.object({
  type: z.literal("memory"),
  maxVectors: z.number().int().positive().optional(),
});

export const VectorDatabaseConfigSchema = z.discriminatedUnion("type", [
  SQLiteVectorConfigSchema,
  ChromaDBConfigSchema,
  QdrantConfigSchema,
  MemoryVectorConfigSchema,
]);

// =============================================================================
// Utility Types and Functions
// =============================================================================

/**
 * Embedding function type
 */
export type EmbeddingFunction = (text: string) => Promise<number[]>;

/**
 * Batch embedding function type
 */
export type BatchEmbeddingFunction = (texts: string[]) => Promise<number[][]>;

/**
 * Embedding provider configuration
 */
export interface EmbeddingConfig {
  /** Single text embedding function */
  embed: EmbeddingFunction;
  /** Batch embedding function (optional, for efficiency) */
  embedBatch?: BatchEmbeddingFunction | undefined;
  /** Embedding dimension */
  dimension: number;
  /** Provider name (for logging) */
  provider: string;
  /** Model name */
  model: string;
}

/**
 * Create a vector record
 */
export function createVectorRecord(
  id: string,
  embedding: number[],
  metadata: Record<string, unknown> = {},
  document?: string
): VectorRecord {
  return {
    id,
    embedding,
    metadata,
    document,
    createdAt: Date.now(),
  };
}

/**
 * Calculate cosine similarity between two vectors
 */
export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length) return 0;

  let dotProduct = 0;
  let normA = 0;
  let normB = 0;

  for (let i = 0; i < a.length; i++) {
    const aVal = a[i] ?? 0;
    const bVal = b[i] ?? 0;
    dotProduct += aVal * bVal;
    normA += aVal * aVal;
    normB += bVal * bVal;
  }

  const magnitude = Math.sqrt(normA) * Math.sqrt(normB);
  return magnitude === 0 ? 0 : dotProduct / magnitude;
}

/**
 * Calculate Euclidean distance between two vectors
 */
export function euclideanDistance(a: number[], b: number[]): number {
  if (a.length !== b.length) return Number.POSITIVE_INFINITY;

  let sum = 0;
  for (let i = 0; i < a.length; i++) {
    const diff = (a[i] ?? 0) - (b[i] ?? 0);
    sum += diff * diff;
  }

  return Math.sqrt(sum);
}

/**
 * Calculate dot product between two vectors
 */
export function dotProduct(a: number[], b: number[]): number {
  if (a.length !== b.length) return 0;

  let sum = 0;
  for (let i = 0; i < a.length; i++) {
    sum += (a[i] ?? 0) * (b[i] ?? 0);
  }

  return sum;
}

/**
 * Convert distance to similarity score (0-1)
 */
export function distanceToScore(distance: number, metric: DistanceMetric): number {
  switch (metric) {
    case "cosine":
      // Cosine distance is 1 - similarity, so score = 1 - distance
      return Math.max(0, 1 - distance);
    case "euclidean":
      // Convert euclidean distance to 0-1 range using exponential decay
      return Math.exp(-distance);
    case "dot_product":
      // Dot product can be negative, normalize to 0-1
      return (distance + 1) / 2;
    default:
      return 0;
  }
}

/**
 * Normalize a vector to unit length
 */
export function normalizeVector(vector: number[]): number[] {
  const magnitude = Math.sqrt(vector.reduce((sum, v) => sum + v * v, 0));
  if (magnitude === 0) return vector;
  return vector.map((v) => v / magnitude);
}

/**
 * Generate a unique vector ID
 */
export function generateVectorId(): string {
  return `vec_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Check if a metadata filter matches a record
 */
export function matchesFilter(metadata: Record<string, unknown>, filter: MetadataFilter): boolean {
  switch (filter.type) {
    case "eq":
      return metadata[filter.field] === filter.value;
    case "ne":
      return metadata[filter.field] !== filter.value;
    case "gt":
      return (metadata[filter.field] as number) > filter.value;
    case "gte":
      return (metadata[filter.field] as number) >= filter.value;
    case "lt":
      return (metadata[filter.field] as number) < filter.value;
    case "lte":
      return (metadata[filter.field] as number) <= filter.value;
    case "in":
      return filter.values.includes(metadata[filter.field]);
    case "contains":
      return String(metadata[filter.field] ?? "").includes(filter.value);
    case "and":
      return filter.filters.every((f) => matchesFilter(metadata, f));
    case "or":
      return filter.filters.some((f) => matchesFilter(metadata, f));
    default:
      return true;
  }
}
