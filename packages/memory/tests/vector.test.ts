/**
 * Vector Database Tests
 *
 * Tests for vector database abstraction layer.
 */

import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { existsSync, unlinkSync } from "node:fs";
import {
  type MetadataFilter,
  type VectorCollection,
  type VectorDatabase,
  type VectorRecord,
  cosineSimilarity,
  createMemoryVectorDB,
  createSQLiteVectorDB,
  createVectorDatabase,
  createVectorRecord,
  distanceToScore,
  dotProduct,
  euclideanDistance,
  generateVectorId,
  matchesFilter,
  normalizeVector,
} from "../src/vector/index.js";

// =============================================================================
// Utility Function Tests
// =============================================================================

describe("Vector Utility Functions", () => {
  describe("generateVectorId", () => {
    test("generates unique IDs", () => {
      const ids = new Set<string>();
      for (let i = 0; i < 100; i++) {
        ids.add(generateVectorId());
      }
      expect(ids.size).toBe(100);
    });

    test("generates IDs with correct prefix", () => {
      const id = generateVectorId();
      expect(id.startsWith("vec_")).toBe(true);
    });
  });

  describe("createVectorRecord", () => {
    test("creates record with required fields", () => {
      const embedding = [0.1, 0.2, 0.3];
      const record = createVectorRecord("test-id", embedding);

      expect(record.id).toBe("test-id");
      expect(record.embedding).toEqual(embedding);
      expect(record.metadata).toEqual({});
      expect(record.document).toBeUndefined();
      expect(record.createdAt).toBeGreaterThan(0);
    });

    test("creates record with metadata and document", () => {
      const record = createVectorRecord("test-id", [0.1, 0.2], { key: "value" }, "document text");

      expect(record.metadata).toEqual({ key: "value" });
      expect(record.document).toBe("document text");
    });
  });

  describe("cosineSimilarity", () => {
    test("returns 1 for identical vectors", () => {
      const v = [1, 2, 3];
      expect(cosineSimilarity(v, v)).toBeCloseTo(1, 5);
    });

    test("returns 0 for orthogonal vectors", () => {
      const v1 = [1, 0];
      const v2 = [0, 1];
      expect(cosineSimilarity(v1, v2)).toBeCloseTo(0, 5);
    });

    test("returns -1 for opposite vectors", () => {
      const v1 = [1, 0];
      const v2 = [-1, 0];
      expect(cosineSimilarity(v1, v2)).toBeCloseTo(-1, 5);
    });

    test("returns 0 for mismatched dimensions", () => {
      expect(cosineSimilarity([1, 2], [1, 2, 3])).toBe(0);
    });
  });

  describe("euclideanDistance", () => {
    test("returns 0 for identical vectors", () => {
      const v = [1, 2, 3];
      expect(euclideanDistance(v, v)).toBeCloseTo(0, 5);
    });

    test("calculates distance correctly", () => {
      const v1 = [0, 0];
      const v2 = [3, 4];
      expect(euclideanDistance(v1, v2)).toBeCloseTo(5, 5);
    });

    test("returns infinity for mismatched dimensions", () => {
      expect(euclideanDistance([1, 2], [1, 2, 3])).toBe(Number.POSITIVE_INFINITY);
    });
  });

  describe("dotProduct", () => {
    test("calculates dot product correctly", () => {
      const v1 = [1, 2, 3];
      const v2 = [4, 5, 6];
      expect(dotProduct(v1, v2)).toBe(32); // 1*4 + 2*5 + 3*6 = 32
    });

    test("returns 0 for orthogonal vectors", () => {
      const v1 = [1, 0];
      const v2 = [0, 1];
      expect(dotProduct(v1, v2)).toBe(0);
    });
  });

  describe("normalizeVector", () => {
    test("normalizes to unit length", () => {
      const v = [3, 4];
      const normalized = normalizeVector(v);
      const magnitude = Math.sqrt(normalized.reduce((sum, x) => sum + x * x, 0));
      expect(magnitude).toBeCloseTo(1, 5);
    });

    test("handles zero vector", () => {
      const v = [0, 0, 0];
      const normalized = normalizeVector(v);
      expect(normalized).toEqual(v);
    });
  });

  describe("distanceToScore", () => {
    test("converts cosine distance", () => {
      expect(distanceToScore(0, "cosine")).toBeCloseTo(1, 5);
      expect(distanceToScore(1, "cosine")).toBeCloseTo(0, 5);
    });

    test("converts euclidean distance", () => {
      expect(distanceToScore(0, "euclidean")).toBeCloseTo(1, 5);
      expect(distanceToScore(1, "euclidean")).toBeLessThan(1);
    });
  });

  describe("matchesFilter", () => {
    const metadata = { name: "test", count: 5, tags: ["a", "b"] };

    test("eq filter", () => {
      expect(matchesFilter(metadata, { type: "eq", field: "name", value: "test" })).toBe(true);
      expect(matchesFilter(metadata, { type: "eq", field: "name", value: "other" })).toBe(false);
    });

    test("ne filter", () => {
      expect(matchesFilter(metadata, { type: "ne", field: "name", value: "other" })).toBe(true);
      expect(matchesFilter(metadata, { type: "ne", field: "name", value: "test" })).toBe(false);
    });

    test("gt filter", () => {
      expect(matchesFilter(metadata, { type: "gt", field: "count", value: 3 })).toBe(true);
      expect(matchesFilter(metadata, { type: "gt", field: "count", value: 5 })).toBe(false);
    });

    test("gte filter", () => {
      expect(matchesFilter(metadata, { type: "gte", field: "count", value: 5 })).toBe(true);
      expect(matchesFilter(metadata, { type: "gte", field: "count", value: 6 })).toBe(false);
    });

    test("lt filter", () => {
      expect(matchesFilter(metadata, { type: "lt", field: "count", value: 10 })).toBe(true);
      expect(matchesFilter(metadata, { type: "lt", field: "count", value: 5 })).toBe(false);
    });

    test("lte filter", () => {
      expect(matchesFilter(metadata, { type: "lte", field: "count", value: 5 })).toBe(true);
      expect(matchesFilter(metadata, { type: "lte", field: "count", value: 4 })).toBe(false);
    });

    test("in filter", () => {
      expect(matchesFilter(metadata, { type: "in", field: "name", values: ["test", "foo"] })).toBe(
        true
      );
      expect(matchesFilter(metadata, { type: "in", field: "name", values: ["foo", "bar"] })).toBe(
        false
      );
    });

    test("contains filter", () => {
      expect(matchesFilter(metadata, { type: "contains", field: "name", value: "es" })).toBe(true);
      expect(matchesFilter(metadata, { type: "contains", field: "name", value: "xyz" })).toBe(
        false
      );
    });

    test("and filter", () => {
      const filter: MetadataFilter = {
        type: "and",
        filters: [
          { type: "eq", field: "name", value: "test" },
          { type: "gt", field: "count", value: 3 },
        ],
      };
      expect(matchesFilter(metadata, filter)).toBe(true);
    });

    test("or filter", () => {
      const filter: MetadataFilter = {
        type: "or",
        filters: [
          { type: "eq", field: "name", value: "other" },
          { type: "gt", field: "count", value: 3 },
        ],
      };
      expect(matchesFilter(metadata, filter)).toBe(true);
    });
  });
});

// =============================================================================
// Memory Vector Database Tests
// =============================================================================

describe("Memory Vector Database", () => {
  let db: VectorDatabase;

  beforeEach(() => {
    db = createMemoryVectorDB();
  });

  afterEach(async () => {
    await db.disconnect();
  });

  describe("Database Operations", () => {
    test("creates and connects", async () => {
      await db.connect();
      expect(db.isConnected()).toBe(true);
    });

    test("disconnects", async () => {
      await db.connect();
      await db.disconnect();
      expect(db.isConnected()).toBe(false);
    });

    test("returns database info", async () => {
      await db.connect();
      const info = await db.info();

      expect(info.type).toBe("memory");
      expect(info.version).toBe("1.0.0");
      expect(info.collections).toBe(0);
      expect(info.totalVectors).toBe(0);
      expect(info.connected).toBe(true);
    });

    test("lists collections", async () => {
      await db.connect();
      const collection = await db.getCollection("test", { dimension: 3 });

      const names = await db.listCollections();
      expect(names).toContain("test");
    });

    test("checks collection existence", async () => {
      await db.connect();
      expect(await db.hasCollection("test")).toBe(false);

      await db.getCollection("test", { dimension: 3 });
      expect(await db.hasCollection("test")).toBe(true);
    });

    test("deletes collection", async () => {
      await db.connect();
      await db.getCollection("test", { dimension: 3 });

      const deleted = await db.deleteCollection("test");
      expect(deleted).toBe(true);
      expect(await db.hasCollection("test")).toBe(false);
    });
  });

  describe("Collection Operations", () => {
    let collection: VectorCollection;

    beforeEach(async () => {
      await db.connect();
      collection = await db.getCollection("test", { dimension: 3, metric: "cosine" });
    });

    test("returns collection info", async () => {
      const info = await collection.info();

      expect(info.name).toBe("test");
      expect(info.count).toBe(0);
      expect(info.dimension).toBe(3);
      expect(info.metric).toBe("cosine");
    });

    test("adds and retrieves vectors", async () => {
      const record: VectorRecord = {
        id: "vec1",
        embedding: [0.1, 0.2, 0.3],
        metadata: { type: "test" },
        document: "test document",
        createdAt: Date.now(),
      };

      await collection.add([record]);

      const retrieved = await collection.get(["vec1"]);
      expect(retrieved).toHaveLength(1);
      expect(retrieved[0]?.id).toBe("vec1");
      expect(retrieved[0]?.metadata).toEqual({ type: "test" });
    });

    test("adds single vector", async () => {
      await collection.addOne({
        id: "vec1",
        embedding: [0.1, 0.2, 0.3],
        metadata: {},
        createdAt: Date.now(),
      });

      const count = await collection.count();
      expect(count).toBe(1);
    });

    test("updates vectors", async () => {
      await collection.addOne({
        id: "vec1",
        embedding: [0.1, 0.2, 0.3],
        metadata: { key: "original" },
        createdAt: Date.now(),
      });

      await collection.update([{ id: "vec1", metadata: { key: "updated" } }]);

      const retrieved = await collection.get(["vec1"]);
      expect(retrieved[0]?.metadata).toEqual({ key: "updated" });
    });

    test("deletes vectors", async () => {
      await collection.addOne({
        id: "vec1",
        embedding: [0.1, 0.2, 0.3],
        metadata: {},
        createdAt: Date.now(),
      });

      await collection.delete(["vec1"]);

      const count = await collection.count();
      expect(count).toBe(0);
    });

    test("searches for similar vectors", async () => {
      // Add vectors
      await collection.add([
        { id: "v1", embedding: [1, 0, 0], metadata: {}, createdAt: Date.now() },
        { id: "v2", embedding: [0.9, 0.1, 0], metadata: {}, createdAt: Date.now() },
        { id: "v3", embedding: [0, 1, 0], metadata: {}, createdAt: Date.now() },
      ]);

      // Search for vector similar to [1, 0, 0]
      const results = await collection.search([1, 0, 0], { limit: 2 });

      expect(results).toHaveLength(2);
      expect(results[0]?.record.id).toBe("v1"); // Most similar
      expect(results[1]?.record.id).toBe("v2"); // Second most similar
      expect(results[0]?.score).toBeGreaterThan(results[1]?.score ?? 0);
    });

    test("searches with metadata filter", async () => {
      await collection.add([
        { id: "v1", embedding: [1, 0, 0], metadata: { category: "a" }, createdAt: Date.now() },
        { id: "v2", embedding: [0.9, 0.1, 0], metadata: { category: "b" }, createdAt: Date.now() },
        { id: "v3", embedding: [0.8, 0.2, 0], metadata: { category: "a" }, createdAt: Date.now() },
      ]);

      const results = await collection.search([1, 0, 0], {
        filter: { type: "eq", field: "category", value: "a" },
      });

      expect(results).toHaveLength(2);
      expect(results.every((r) => r.record.metadata.category === "a")).toBe(true);
    });

    test("counts vectors with filter", async () => {
      await collection.add([
        { id: "v1", embedding: [1, 0, 0], metadata: { type: "a" }, createdAt: Date.now() },
        { id: "v2", embedding: [0, 1, 0], metadata: { type: "b" }, createdAt: Date.now() },
        { id: "v3", embedding: [0, 0, 1], metadata: { type: "a" }, createdAt: Date.now() },
      ]);

      const totalCount = await collection.count();
      expect(totalCount).toBe(3);

      const filteredCount = await collection.count({ type: "eq", field: "type", value: "a" });
      expect(filteredCount).toBe(2);
    });

    test("clears collection", async () => {
      await collection.add([
        { id: "v1", embedding: [1, 0, 0], metadata: {}, createdAt: Date.now() },
        { id: "v2", embedding: [0, 1, 0], metadata: {}, createdAt: Date.now() },
      ]);

      await collection.clear();

      const count = await collection.count();
      expect(count).toBe(0);
    });
  });
});

// =============================================================================
// SQLite Vector Database Tests
// =============================================================================

describe("SQLite Vector Database", () => {
  const testDbPath = "./test-vectors.db";
  let db: VectorDatabase;

  beforeEach(() => {
    db = createSQLiteVectorDB({ type: "sqlite", path: testDbPath });
  });

  afterEach(async () => {
    await db.disconnect();
    // Clean up test database
    try {
      if (existsSync(testDbPath)) {
        unlinkSync(testDbPath);
      }
    } catch {
      // Ignore cleanup errors
    }
  });

  test("creates and connects", async () => {
    await db.connect();
    expect(db.isConnected()).toBe(true);
    expect(existsSync(testDbPath)).toBe(true);
  });

  test("returns database info", async () => {
    await db.connect();
    const info = await db.info();

    expect(info.type).toBe("sqlite");
    expect(info.connected).toBe(true);
  });

  test("creates and manages collections", async () => {
    await db.connect();

    const collection = await db.getCollection("embeddings", { dimension: 128 });
    expect(collection.name).toBe("embeddings");

    const hasIt = await db.hasCollection("embeddings");
    expect(hasIt).toBe(true);

    const list = await db.listCollections();
    expect(list).toContain("embeddings");
  });

  test("adds and searches vectors", async () => {
    await db.connect();
    const collection = await db.getCollection("test", { dimension: 3 });

    // Add vectors
    await collection.add([
      { id: "v1", embedding: [1, 0, 0], metadata: { label: "x" }, createdAt: Date.now() },
      { id: "v2", embedding: [0, 1, 0], metadata: { label: "y" }, createdAt: Date.now() },
      { id: "v3", embedding: [0, 0, 1], metadata: { label: "z" }, createdAt: Date.now() },
    ]);

    // Search
    const results = await collection.search([1, 0, 0], { limit: 2 });
    expect(results).toHaveLength(2);
    expect(results[0]?.record.id).toBe("v1");
  });

  test("persists data across connections", async () => {
    await db.connect();
    const collection = await db.getCollection("persistent", { dimension: 3 });
    await collection.addOne({
      id: "persist-test",
      embedding: [1, 2, 3],
      metadata: { key: "value" },
      createdAt: Date.now(),
    });
    await db.disconnect();

    // Reconnect
    db = createSQLiteVectorDB({ type: "sqlite", path: testDbPath });
    await db.connect();

    const hasCollection = await db.hasCollection("persistent");
    expect(hasCollection).toBe(true);

    const collection2 = await db.getCollection("persistent", { dimension: 3 });
    const retrieved = await collection2.get(["persist-test"]);
    expect(retrieved).toHaveLength(1);
    expect(retrieved[0]?.metadata.key).toBe("value");
  });
});

// =============================================================================
// Factory Tests
// =============================================================================

describe("createVectorDatabase Factory", () => {
  test("creates memory database", () => {
    const db = createVectorDatabase({ type: "memory" });
    expect(db.type).toBe("memory");
  });

  test("creates sqlite database", () => {
    const db = createVectorDatabase({ type: "sqlite", path: ":memory:" });
    expect(db.type).toBe("sqlite");
  });

  test("throws on invalid config", () => {
    expect(() => createVectorDatabase({ type: "invalid" } as any)).toThrow();
  });

  test("throws on qdrant (not implemented)", () => {
    expect(() => createVectorDatabase({ type: "qdrant", url: "http://localhost:6333" })).toThrow(
      /not yet implemented/
    );
  });
});
