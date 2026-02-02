import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  type MemoryBackendType,
  type MemoryService,
  createDegradedMemoryService,
} from "../degraded";

function createMockBackend(): MemoryService {
  return {
    store: vi.fn().mockResolvedValue(undefined),
    retrieve: vi.fn().mockResolvedValue({ some: "data" }),
    search: vi.fn().mockResolvedValue([{ key: "test", value: { some: "data" }, score: 1 }]),
    delete: vi.fn().mockResolvedValue(true),
  };
}

describe("Memory Fallback", () => {
  let vectorBackend: MemoryService;
  let sqliteBackend: MemoryService;
  let memoryBackend: MemoryService;
  let backends: Map<MemoryBackendType, MemoryService>;

  beforeEach(() => {
    vi.useFakeTimers();
    vectorBackend = createMockBackend();
    sqliteBackend = createMockBackend();
    memoryBackend = createMockBackend();

    backends = new Map([
      ["vector", vectorBackend],
      ["sqlite", sqliteBackend],
      ["memory", memoryBackend],
    ]);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("should start with primary backend", () => {
    const service = createDegradedMemoryService(
      {
        primary: "vector",
        fallbackChain: ["sqlite", "memory"],
        healthCheckIntervalMs: 5000,
        recoveryAttemptIntervalMs: 10000,
      },
      backends
    );

    expect(service.getCurrentBackend()).toBe("vector");
    const health = service.getHealth();
    expect(health.status).toBe("healthy");
    expect(health.fallbacksUsed).toBe(0);
  });

  it("should fall back to SQLite when vector DB fails", async () => {
    const service = createDegradedMemoryService(
      {
        primary: "vector",
        fallbackChain: ["sqlite", "memory"],
        healthCheckIntervalMs: 5000,
        recoveryAttemptIntervalMs: 10000,
      },
      backends
    );

    // Mock vector backend failure
    (vectorBackend.store as any).mockRejectedValueOnce(new Error("Vector DB connection failed"));

    await service.store("test-key", "test-value");

    expect(service.getCurrentBackend()).toBe("sqlite");
    expect(sqliteBackend.store).toHaveBeenCalledWith("test-key", "test-value", undefined);

    const health = service.getHealth();
    expect(health.status).toBe("degraded");
    expect(health.fallbacksUsed).toBe(1);
  });

  it("should fall back to in-memory when SQLite fails", async () => {
    const service = createDegradedMemoryService(
      {
        primary: "vector",
        fallbackChain: ["sqlite", "memory"],
        healthCheckIntervalMs: 5000,
        recoveryAttemptIntervalMs: 10000,
      },
      backends
    );

    // Mock vector and sqlite failures
    (vectorBackend.store as any).mockRejectedValueOnce(new Error("Vector failed"));
    (sqliteBackend.store as any).mockRejectedValueOnce(new Error("SQLite failed"));

    await service.store("test-key", "test-value");

    expect(service.getCurrentBackend()).toBe("memory");
    expect(memoryBackend.store).toHaveBeenCalledWith("test-key", "test-value", undefined);

    const health = service.getHealth();
    expect(health.status).toBe("degraded");
    expect(health.fallbacksUsed).toBe(2);
  });

  it("should recover to primary when available", async () => {
    const service = createDegradedMemoryService(
      {
        primary: "vector",
        fallbackChain: ["sqlite", "memory"],
        healthCheckIntervalMs: 5000,
        recoveryAttemptIntervalMs: 10000,
      },
      backends
    );

    // Initial failure to trigger fallback
    (vectorBackend.store as any).mockRejectedValueOnce(new Error("Vector failed"));
    await service.store("test-key", "test-value");
    expect(service.getCurrentBackend()).toBe("sqlite");

    // Vector backend is healthy again
    (vectorBackend.store as any).mockResolvedValue(undefined);
    (vectorBackend.retrieve as any).mockResolvedValue({ timestamp: Date.now() });

    // Wait for recovery check
    vi.advanceTimersByTime(10001);

    // Recovery attempt is async, so we need to wait a bit
    // But since we use fake timers and mock everything, it might be synchronous or we can await a force recovery
    await service.forceRecovery();

    expect(service.getCurrentBackend()).toBe("vector");
    expect(service.getHealth().status).toBe("healthy");
  });

  it("should sync writes to all available backends", async () => {
    const service = createDegradedMemoryService(
      {
        primary: "vector",
        fallbackChain: ["sqlite", "memory"],
        healthCheckIntervalMs: 5000,
        recoveryAttemptIntervalMs: 10000,
      },
      backends
    );

    await service.store("sync-key", "sync-value");

    expect(vectorBackend.store).toHaveBeenCalledWith("sync-key", "sync-value", undefined);
    expect(sqliteBackend.store).toHaveBeenCalledWith("sync-key", "sync-value", undefined);
    expect(memoryBackend.store).toHaveBeenCalledWith("sync-key", "sync-value", undefined);
  });
});
