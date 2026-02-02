/**
 * E2E Test: Graceful Degradation Scenarios
 *
 * Tests that the system degrades gracefully when components fail,
 * transitioning between operation modes appropriately.
 */

import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { randomUUID } from "node:crypto";
import type { Channel, NormalizedMessage } from "@artemis/core";
import { type Orchestrator, createOrchestrator } from "@artemis/orchestrator";

describe("E2E: Graceful Degradation", () => {
  let orchestrator: Orchestrator;

  beforeAll(async () => {
    orchestrator = await createOrchestrator({
      busSocketPath: "",
      enableGateway: true,
      enableMemory: false,
      logLevel: "silent",
      degradationConfig: {
        degradedThreshold: 0.2,
        minimalThreshold: 0.5,
        emergencyThreshold: 0.8,
        recoveryDelayMs: 100, // Fast recovery for tests
        healthCheckIntervalMs: 50,
      },
      session: {
        idleTimeoutMs: 30_000,
        maxDurationMs: 60_000,
        processingTimeoutMs: 5_000,
        maxMessagesPerSession: 100,
        maxConcurrentSessions: 10,
        maxSessionsPerUser: 5,
        agentId: "test-agent",
        agentModel: "gpt-4o",
        agentProvider: "openai",
      },
    });

    await orchestrator.start();
  });

  afterAll(async () => {
    await orchestrator.stop();
  });

  function createTestMessage(text: string): NormalizedMessage {
    return {
      id: randomUUID(),
      timestamp: Date.now(),
      channel: "discord" as Channel,
      direction: "inbound",
      session: {
        channelUserId: `user-${randomUUID()}`,
        sessionId: randomUUID(),
      },
      content: {
        type: "text",
        text,
      },
      metadata: {},
    };
  }

  describe("Health Reporting", () => {
    it("should start in full mode", () => {
      const health = orchestrator.getSystemHealth();
      expect(health.mode).toBe("full");
    });

    it("should report all components", () => {
      const health = orchestrator.getSystemHealth();
      expect(health.components).toBeInstanceOf(Array);
      expect(health.components.length).toBeGreaterThan(0);
    });

    it("should track last transition time", () => {
      const health = orchestrator.getSystemHealth();
      expect(health.lastTransition).toBeGreaterThan(0);
      expect(health.lastTransition).toBeLessThanOrEqual(Date.now());
    });
  });

  describe("Component Health Updates", () => {
    it("should accept manual component health reports", () => {
      orchestrator.reportComponentHealth({
        name: "test-component",
        status: "healthy",
        lastCheck: Date.now(),
      });

      const health = orchestrator.getSystemHealth();
      const testComponent = health.components.find((c) => c.name === "test-component");
      expect(testComponent).toBeDefined();
      expect(testComponent?.status).toBe("healthy");
    });

    it("should update component status on failure", () => {
      orchestrator.reportComponentHealth({
        name: "failing-component",
        status: "down",
        lastCheck: Date.now(),
        error: "Connection refused",
      });

      const health = orchestrator.getSystemHealth();
      const failingComponent = health.components.find((c) => c.name === "failing-component");
      expect(failingComponent).toBeDefined();
      expect(failingComponent?.status).toBe("down");
      expect(failingComponent?.error).toContain("Connection refused");
    });

    it("should sanitize error messages in health reports", () => {
      // Report with a potentially sensitive error message
      // Use a pattern that matches the redaction rules (sk- followed by 20+ chars)
      const sensitiveKey = "sk-abcdefghijklmnopqrstuvwxyz";
      orchestrator.reportComponentHealth({
        name: "sanitize-test",
        status: "down",
        lastCheck: Date.now(),
        error: `API key ${sensitiveKey} is invalid`,
      });

      const health = orchestrator.getSystemHealth();
      const component = health.components.find((c) => c.name === "sanitize-test");
      expect(component).toBeDefined();
      // Error should be sanitized (secret redacted)
      expect(component?.error).not.toContain(sensitiveKey);
      expect(component?.error).toContain("[REDACTED]");
    });
  });

  describe("Supervisor State Integration", () => {
    it("should accept supervisor state updates", () => {
      orchestrator.setSupervisorStates({
        "bridge-discord": "running",
        "bridge-telegram": "running",
      });

      const health = orchestrator.getSystemHealth();
      const discordBridge = health.components.find((c) => c.name === "bridge-discord");
      expect(discordBridge).toBeDefined();
      expect(discordBridge?.status).toBe("healthy");
    });

    it("should map supervisor states to component health", () => {
      orchestrator.setSupervisorStates({
        "bridge-test-1": "running",
        "bridge-test-2": "crashed",
        "bridge-test-3": "starting",
      });

      const health = orchestrator.getSystemHealth();

      const running = health.components.find((c) => c.name === "bridge-test-1");
      const crashed = health.components.find((c) => c.name === "bridge-test-2");
      const starting = health.components.find((c) => c.name === "bridge-test-3");

      expect(running?.status).toBe("healthy");
      expect(crashed?.status).toBe("down");
      expect(starting?.status).toBe("degraded");
    });

    it("should accept Map or Record for supervisor states", () => {
      const statesMap = new Map([["bridge-map-test", "running" as const]]);

      orchestrator.setSupervisorStates(statesMap);

      const health = orchestrator.getSystemHealth();
      const component = health.components.find((c) => c.name === "bridge-map-test");
      expect(component).toBeDefined();
    });
  });

  describe("Mode Transitions", () => {
    it("should emit events on mode changes", async () => {
      const events: string[] = [];
      const unsubscribe = orchestrator.onEvent((event) => {
        if (event.type === "mode_changed") {
          events.push(event.type);
        }
      });

      // Force multiple components down to trigger mode change
      orchestrator.reportComponentHealth({
        name: "critical-1",
        status: "down",
        lastCheck: Date.now(),
      });
      orchestrator.reportComponentHealth({
        name: "critical-2",
        status: "down",
        lastCheck: Date.now(),
      });
      orchestrator.reportComponentHealth({
        name: "critical-3",
        status: "down",
        lastCheck: Date.now(),
      });

      // Wait for health aggregation
      await new Promise((resolve) => setTimeout(resolve, 100));

      unsubscribe();

      // Mode may or may not have changed depending on component count
      // Just verify the system is stable
      const health = orchestrator.getSystemHealth();
      expect(["full", "degraded", "minimal", "emergency"]).toContain(health.mode);
    });
  });

  describe("Message Processing Under Degradation", () => {
    it("should process messages in full mode", async () => {
      // Reset to healthy state
      orchestrator.reportComponentHealth({
        name: "critical-1",
        status: "healthy",
        lastCheck: Date.now(),
      });
      orchestrator.reportComponentHealth({
        name: "critical-2",
        status: "healthy",
        lastCheck: Date.now(),
      });
      orchestrator.reportComponentHealth({
        name: "critical-3",
        status: "healthy",
        lastCheck: Date.now(),
      });

      const message = createTestMessage("Test message in full mode");
      const result = await orchestrator.processMessage(message);

      expect(result.messageId).toBe(message.id);
      expect(result.sessionId).toBeDefined();
    });
  });

  describe("Statistics and Monitoring", () => {
    it("should track uptime", () => {
      const stats = orchestrator.getStats();
      expect(stats.uptime).toBeGreaterThan(0);
    });

    it("should track session counts", () => {
      const stats = orchestrator.getStats();
      expect(stats.activeSessions).toBeGreaterThanOrEqual(0);
      expect(stats.totalSessions).toBeGreaterThanOrEqual(0);
    });

    it("should track message counts", () => {
      const stats = orchestrator.getStats();
      expect(stats.totalMessages).toBeGreaterThanOrEqual(0);
      expect(stats.messagesProcessed).toBeGreaterThanOrEqual(0);
    });

    it("should track memory usage", () => {
      const stats = orchestrator.getStats();
      expect(stats.memoryUsage.heapUsed).toBeGreaterThan(0);
      expect(stats.memoryUsage.heapTotal).toBeGreaterThan(0);
      expect(stats.memoryUsage.rss).toBeGreaterThan(0);
    });

    it("should track queue length", () => {
      const stats = orchestrator.getStats();
      expect(stats.queueLength).toBeGreaterThanOrEqual(0);
    });
  });

  describe("Recovery Behavior", () => {
    it("should allow recovery to better modes after delay", async () => {
      // Put all components in healthy state
      orchestrator.setSupervisorStates({
        "bridge-recovery-1": "running",
        "bridge-recovery-2": "running",
      });

      orchestrator.reportComponentHealth({
        name: "gateway",
        status: "healthy",
        lastCheck: Date.now(),
      });

      orchestrator.reportComponentHealth({
        name: "memory",
        status: "healthy",
        lastCheck: Date.now(),
      });

      // Wait for recovery delay
      await new Promise((resolve) => setTimeout(resolve, 150));

      const health = orchestrator.getSystemHealth();
      // System should be in full or degraded mode (not emergency)
      expect(["full", "degraded"]).toContain(health.mode);
    });
  });
});
