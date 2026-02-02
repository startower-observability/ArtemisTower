import type { NormalizedMessage } from "@artemis/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createOrchestrator } from "../orchestrator";
import { DEFAULT_SESSION_CONFIG } from "../types";

// Mock dependencies
vi.mock("@artemis/agent", () => ({
  createAgent: vi.fn(() => ({
    run: vi.fn().mockResolvedValue({
      response: "Hello from agent",
      tokenUsage: { promptTokens: 10, completionTokens: 10, totalTokens: 20 },
    }),
  })),
}));

vi.mock("@artemis/bus", () => ({
  createClient: vi.fn(() => ({
    isConnected: vi.fn().mockReturnValue(true),
    connect: vi.fn().mockResolvedValue(undefined),
    disconnect: vi.fn().mockResolvedValue(undefined),
    send: vi.fn().mockResolvedValue(undefined),
  })),
}));

vi.mock("@artemis/gateway", () => ({
  createGateway: vi.fn(() => ({
    process: vi.fn().mockResolvedValue({ status: "allowed" }),
    shutdown: vi.fn().mockResolvedValue(undefined),
  })),
}));

vi.mock("@artemis/memory", () => ({
  createMemoryService: vi.fn(() => ({
    store: vi.fn().mockResolvedValue(undefined),
    retrieve: vi.fn().mockResolvedValue(null),
    search: vi.fn().mockResolvedValue([]),
    delete: vi.fn().mockResolvedValue(true),
  })),
}));

describe("Graceful Degradation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe("Operation Modes", () => {
    it("should start in full mode", async () => {
      const orchestrator = await createOrchestrator({
        enableGateway: true,
        enableMemory: true,
      });
      const health = orchestrator.getSystemHealth();
      expect(health.mode).toBe("full");
    });

    it("should transition to degraded when components fail", async () => {
      const orchestrator = await createOrchestrator({
        degradationConfig: {
          degradedThreshold: 0.1,
          minimalThreshold: 0.5,
          emergencyThreshold: 0.8,
          recoveryDelayMs: 30000,
          healthCheckIntervalMs: 5000,
        },
      });

      // Reporting one component down should trigger degraded mode (1/6 components approx)
      orchestrator.reportComponentHealth({
        name: "gateway",
        status: "down",
        error: "Connection failed",
        lastCheck: Date.now(),
      });

      const health = orchestrator.getSystemHealth();
      expect(health.mode).toBe("degraded");
    });

    it("should transition to minimal when many components fail", async () => {
      const orchestrator = await createOrchestrator({});

      // Report multiple components down
      const now = Date.now();
      orchestrator.reportComponentHealth({ name: "gateway", status: "down", lastCheck: now });
      orchestrator.reportComponentHealth({ name: "memory", status: "down", lastCheck: now });
      orchestrator.reportComponentHealth({ name: "bus", status: "down", lastCheck: now });
      orchestrator.reportComponentHealth({ name: "llm", status: "down", lastCheck: now });

      const health = orchestrator.getSystemHealth();
      expect(health.mode).toBe("minimal");
    });

    it("should transition to emergency at high failure rate", async () => {
      const orchestrator = await createOrchestrator({});

      // Report almost all components down
      const now = Date.now();
      orchestrator.reportComponentHealth({ name: "gateway", status: "down", lastCheck: now });
      orchestrator.reportComponentHealth({ name: "memory", status: "down", lastCheck: now });
      orchestrator.reportComponentHealth({ name: "bus", status: "down", lastCheck: now });
      orchestrator.reportComponentHealth({ name: "llm", status: "down", lastCheck: now });
      orchestrator.reportComponentHealth({ name: "sandbox", status: "down", lastCheck: now });
      orchestrator.reportComponentHealth({ name: "bridges", status: "down", lastCheck: now });

      const health = orchestrator.getSystemHealth();
      expect(health.mode).toBe("emergency");
    });

    it("should emit mode_changed event on transitions", async () => {
      const orchestrator = await createOrchestrator({
        degradationConfig: {
          degradedThreshold: 0.1,
          minimalThreshold: 0.5,
          emergencyThreshold: 0.8,
          recoveryDelayMs: 30000,
          healthCheckIntervalMs: 5000,
        },
      });
      const onEvent = vi.fn();
      orchestrator.onEvent(onEvent);

      orchestrator.reportComponentHealth({
        name: "gateway",
        status: "down",
        lastCheck: Date.now(),
      });

      // Wait for microtasks
      await Promise.resolve();

      expect(onEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          type: "mode_changed",
        })
      );
    });

    it("should delay recovery to prevent flapping", async () => {
      const recoveryDelayMs = 30000;
      const orchestrator = await createOrchestrator({
        degradationConfig: {
          recoveryDelayMs,
          degradedThreshold: 0.1, // Lower threshold so 1 component triggers it
          minimalThreshold: 0.5,
          emergencyThreshold: 0.8,
          healthCheckIntervalMs: 5000,
        },
      });

      // Go to degraded
      const now = Date.now();
      orchestrator.reportComponentHealth({ name: "gateway", status: "down", lastCheck: now });
      expect(orchestrator.getSystemHealth().mode).toBe("degraded");

      // Fix component immediately
      orchestrator.reportComponentHealth({ name: "gateway", status: "healthy", lastCheck: now });

      // Should still be in degraded due to recovery delay
      expect(orchestrator.getSystemHealth().mode).toBe("degraded");

      // Wait for delay
      vi.advanceTimersByTime(recoveryDelayMs + 100);

      // Manual trigger of health aggregation if needed, but reportComponentHealth already triggers it
      // However, it checks the delay against health.lastTransition
      orchestrator.reportComponentHealth({
        name: "gateway",
        status: "healthy",
        lastCheck: Date.now(),
      });

      expect(orchestrator.getSystemHealth().mode).toBe("full");
    });
  });

  describe("Mode Policies", () => {
    it("should block requests in emergency mode", async () => {
      const orchestrator = await createOrchestrator({});

      // Force emergency mode
      const now = Date.now();
      orchestrator.reportComponentHealth({ name: "gateway", status: "down", lastCheck: now });
      orchestrator.reportComponentHealth({ name: "memory", status: "down", lastCheck: now });
      orchestrator.reportComponentHealth({ name: "bus", status: "down", lastCheck: now });
      orchestrator.reportComponentHealth({ name: "llm", status: "down", lastCheck: now });
      orchestrator.reportComponentHealth({ name: "sandbox", status: "down", lastCheck: now });
      orchestrator.reportComponentHealth({ name: "bridges", status: "down", lastCheck: now });

      expect(orchestrator.getSystemHealth().mode).toBe("emergency");

      const message: NormalizedMessage = {
        id: "1",
        timestamp: Date.now(),
        channel: "whatsapp",
        direction: "inbound",
        content: { type: "text", text: "Hello" },
        session: { sessionId: "sess-1", channelUserId: "user1", channelAccountId: "acc1" },
        metadata: {},
      };

      const result = await orchestrator.processMessage(message);
      expect(result.blocked).toBe(true);
      expect(result.success).toBe(false);
    });

    it("should disable optional features in minimal mode", async () => {
      vi.useRealTimers();
      const orchestrator = await createOrchestrator({
        enableGateway: true,
        enableMemory: true,
        session: {
          ...DEFAULT_SESSION_CONFIG,
          processingTimeoutMs: 1000, // Short timeout for test
        },
      });

      // Force minimal mode
      const now = Date.now();
      orchestrator.reportComponentHealth({ name: "gateway", status: "down", lastCheck: now });
      orchestrator.reportComponentHealth({ name: "memory", status: "down", lastCheck: now });
      orchestrator.reportComponentHealth({ name: "bus", status: "down", lastCheck: now });
      orchestrator.reportComponentHealth({ name: "llm", status: "down", lastCheck: now });

      expect(orchestrator.getSystemHealth().mode).toBe("minimal");

      const message: NormalizedMessage = {
        id: "2",
        timestamp: Date.now(),
        channel: "whatsapp",
        direction: "inbound",
        content: { type: "text", text: "Hello" },
        session: { sessionId: "sess-2", channelUserId: "user2", channelAccountId: "acc2" },
        metadata: {},
      };

      await orchestrator.start();
      await orchestrator.processMessage(message);
      await orchestrator.stop();

      const { createGateway } = await import("@artemis/gateway");
      const gateway = (createGateway as any).mock.results[0]?.value;
      if (gateway) {
        // Gateway should NOT be called in minimal mode
        expect(gateway.process).not.toHaveBeenCalled();
      }

      // Check agent creation does not include memory
      const { createAgent } = await import("@artemis/agent");
      expect(createAgent).toHaveBeenCalledWith(
        expect.not.objectContaining({
          memory: expect.anything(),
        })
      );
    });
  });

  describe("Health Aggregation", () => {
    it("should aggregate component health correctly", async () => {
      const orchestrator = await createOrchestrator({});
      orchestrator.reportComponentHealth({
        name: "custom-service",
        status: "healthy",
        lastCheck: Date.now(),
      });

      const health = orchestrator.getSystemHealth();
      const component = health.components.find((c) => c.name === "custom-service");
      expect(component).toBeDefined();
      expect(component?.status).toBe("healthy");
    });

    it("should accept supervisor states", async () => {
      const orchestrator = await createOrchestrator({});
      orchestrator.setSupervisorStates({
        "bridge-whatsapp": "running",
        "bridge-discord": "crashed",
      });

      const health = orchestrator.getSystemHealth();
      const whatsapp = health.components.find((c) => c.name === "bridge-whatsapp");
      const discord = health.components.find((c) => c.name === "bridge-discord");

      expect(whatsapp?.status).toBe("healthy");
      expect(discord?.status).toBe("down");
    });
  });
});
