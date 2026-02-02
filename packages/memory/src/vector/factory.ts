/**
 * Vector Database Factory
 *
 * Creates vector database instances based on configuration.
 * Supports multiple backends: SQLite (local), ChromaDB, Qdrant, Memory
 */

import { createChromaDB } from "./chromadb.js";
import { createMemoryVectorDB } from "./memory.js";
import { createSQLiteVectorDB } from "./sqlite.js";
import type {
  ChromaDBConfig,
  MemoryVectorConfig,
  QdrantConfig,
  SQLiteVectorConfig,
  VectorDatabase,
  VectorDatabaseConfig,
  VectorDatabaseType,
} from "./types.js";
import { VectorDatabaseConfigSchema } from "./types.js";

// =============================================================================
// Factory Function
// =============================================================================

/**
 * Create a vector database instance from configuration
 *
 * @example
 * ```typescript
 * // SQLite (local, no external dependencies)
 * const db = createVectorDatabase({ type: "sqlite", path: "./vectors.db" });
 *
 * // In-memory (for testing)
 * const db = createVectorDatabase({ type: "memory" });
 *
 * // ChromaDB (requires running server)
 * const db = createVectorDatabase({ type: "chromadb", url: "http://localhost:8000" });
 * ```
 */
export function createVectorDatabase(config: VectorDatabaseConfig): VectorDatabase {
  // Validate configuration
  const result = VectorDatabaseConfigSchema.safeParse(config);
  if (!result.success) {
    throw new Error(`Invalid vector database config: ${result.error.message}`);
  }

  const validConfig = result.data;

  switch (validConfig.type) {
    case "sqlite":
      return createSQLiteVectorDB(validConfig as SQLiteVectorConfig);

    case "chromadb":
      return createChromaDB(validConfig as ChromaDBConfig);

    case "qdrant":
      return createQdrantVectorDB(validConfig as QdrantConfig);

    case "memory":
      return createMemoryVectorDB(validConfig as MemoryVectorConfig);

    default:
      throw new Error(
        `Unsupported vector database type: ${(validConfig as VectorDatabaseConfig).type}`
      );
  }
}

// =============================================================================
// Qdrant Adapter (Stub - can be implemented later)
// =============================================================================

/**
 * Create a Qdrant vector database client
 *
 * NOTE: This is a stub implementation. Full Qdrant support can be added later.
 */
export function createQdrantVectorDB(_config: QdrantConfig): VectorDatabase {
  throw new Error(
    "Qdrant adapter not yet implemented. Use SQLite for local development or ChromaDB for production."
  );
}

// =============================================================================
// Helper Functions
// =============================================================================

/**
 * Get the default vector database configuration for a given type
 */
export function getDefaultConfig(type: VectorDatabaseType): VectorDatabaseConfig {
  switch (type) {
    case "sqlite":
      return { type: "sqlite", path: "./artemis-vectors.db" };
    case "chromadb":
      return { type: "chromadb", url: "http://localhost:8000" };
    case "qdrant":
      return { type: "qdrant", url: "http://localhost:6333" };
    case "memory":
      return { type: "memory" };
    default:
      throw new Error(`Unknown vector database type: ${type}`);
  }
}

/**
 * Check if a vector database type requires an external service
 */
export function requiresExternalService(type: VectorDatabaseType): boolean {
  switch (type) {
    case "sqlite":
    case "memory":
      return false;
    case "chromadb":
    case "qdrant":
      return true;
    default:
      return false;
  }
}

/**
 * Get recommended batch size for a vector database type
 */
export function getRecommendedBatchSize(type: VectorDatabaseType): number {
  switch (type) {
    case "sqlite":
      return 100; // SQLite works well with moderate batches
    case "chromadb":
      return 500; // ChromaDB can handle larger batches
    case "qdrant":
      return 500; // Qdrant can handle larger batches
    case "memory":
      return 1000; // Memory is very fast
    default:
      return 100;
  }
}
