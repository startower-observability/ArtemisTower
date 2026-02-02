/**
 * Vector Database Module
 *
 * Abstraction layer for vector database operations.
 * Supports multiple backends: SQLite (local), ChromaDB, Qdrant, Memory
 *
 * @example
 * ```typescript
 * import { createVectorDatabase, generateVectorId } from "@artemis/memory/vector";
 *
 * // Create a local SQLite vector database
 * const db = createVectorDatabase({ type: "sqlite", path: "./vectors.db" });
 * await db.connect();
 *
 * // Create a collection
 * const collection = await db.getCollection("embeddings", { dimension: 1536 });
 *
 * // Add vectors
 * await collection.add([
 *   {
 *     id: generateVectorId(),
 *     embedding: [0.1, 0.2, ...],
 *     metadata: { type: "document" },
 *     document: "Hello world",
 *     createdAt: Date.now(),
 *   }
 * ]);
 *
 * // Search for similar vectors
 * const results = await collection.search([0.1, 0.2, ...], { limit: 10 });
 * ```
 */

// Types and interfaces
export type {
  BatchEmbeddingFunction,
  ChromaDBConfig,
  CollectionInfo,
  CollectionOptions,
  DatabaseInfo,
  DistanceMetric,
  EmbeddingConfig,
  EmbeddingFunction,
  MemoryVectorConfig,
  MetadataFilter,
  QdrantConfig,
  SQLiteVectorConfig,
  VectorCollection,
  VectorDatabase,
  VectorDatabaseConfig,
  VectorDatabaseType,
  VectorRecord,
  VectorSearchOptions,
  VectorSearchResult,
} from "./types.js";

// Validation schemas
export {
  ChromaDBConfigSchema,
  DistanceMetricSchema,
  MemoryVectorConfigSchema,
  QdrantConfigSchema,
  SQLiteVectorConfigSchema,
  VectorDatabaseConfigSchema,
  VectorRecordSchema,
  VectorSearchOptionsSchema,
} from "./types.js";

// Utility functions
export {
  cosineSimilarity,
  createVectorRecord,
  distanceToScore,
  dotProduct,
  euclideanDistance,
  generateVectorId,
  matchesFilter,
  normalizeVector,
} from "./types.js";

// Factory function (main entry point)
export {
  createVectorDatabase,
  createQdrantVectorDB,
  getDefaultConfig,
  getRecommendedBatchSize,
  requiresExternalService,
} from "./factory.js";

// Individual adapters (for direct use)
export { createSQLiteVectorDB } from "./sqlite.js";
export { createChromaDB } from "./chromadb.js";
export { createMemoryVectorDB } from "./memory.js";
