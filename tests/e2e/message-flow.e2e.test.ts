/**
 * E2E Test: Full Message Flow
 *
 * Tests the complete message flow:
 * Bridge -> Gateway -> Orchestrator -> Agent -> Response
 */

import { afterAll, beforeAll, describe, expect, it, mock } from "bun:test";
import { randomUUID } from "node:crypto";

// Mock the AI SDK to avoid actual API calls
mock.module("ai", () => ({
  generateText: async () => ({
    text: "This is a mock response from the AI.",
    usage: { promptTokens: 10, completionTokens: 20, totalTokens: 30 },
    finishReason: "stop",
  }),
  streamText: async function* () {
    yield { text: "This is ", usage: null };
    yield { text: "a mock ", usage: null };
    yield { text: "response.", usage: { promptTokens: 10, completionTokens: 20, totalTokens: 30 } };
  },
}));

import type { Channel, NormalizedMessage } from "@artemis/core";
import { type Gateway, createGateway } from "@artemis/gateway";
import { type Orchestrator, createOrchestrator } from "@artemis/orchestrator";

describe("E2E: Full Message Flow", () => {
  let orchestrator: Orchestrator;
  let gateway: Gateway;

  beforeAll(async () => {
    // Create gateway with test configuration
    gateway = createGateway({
      defaultRateLimit: {
        windowMs: 60_000,
        maxRequests: 100,
      },
      contentScanThreshold: 0.8,
    });

    // Create orchestrator with test configuration
    orchestrator = await createOrchestrator({
      busSocketPath: "", // No bus for E2E test
      enableGateway: true,
      enableMemory: false, // Disable memory for faster tests
      logLevel: "silent",
      session: {
        idleTimeoutMs: 30_000,
        maxDurationMs: 60_000,
        processingTimeoutMs: 10_000,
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
    await gateway.shutdown();
  });

  function createTestMessage(
    text: string,
    userId = "test-user-123",
    channel: Channel = "discord"
  ): NormalizedMessage {
    return {
      id: randomUUID(),
      timestamp: Date.now(),
      channel,
      direction: "inbound",
      session: {
        channelUserId: userId,
        sessionId: randomUUID(),
      },
      content: {
        type: "text",
        text,
      },
      metadata: {},
    };
  }

  describe("Gateway Processing", () => {
    it("should allow clean messages through gateway", async () => {
      const result = await gateway.process({
        id: randomUUID(),
        timestamp: Date.now(),
        channel: "discord",
        userId: "test-user",
        content: "Hello, how are you?",
        metadata: {},
      });

      expect(result.status).toBe("allowed");
    });

    it("should rate limit excessive requests", async () => {
      // Create a gateway with very low rate limit
      const limitedGateway = createGateway({
        defaultRateLimit: {
          windowMs: 60_000,
          maxRequests: 2,
        },
        contentScanThreshold: 0.8,
      });

      const userId = `rate-limit-test-${randomUUID()}`;

      // First two requests should pass
      for (let i = 0; i < 2; i++) {
        const result = await limitedGateway.process({
          id: randomUUID(),
          timestamp: Date.now(),
          channel: "telegram",
          userId,
          content: `Message ${i + 1}`,
          metadata: {},
        });
        expect(result.status).toBe("allowed");
      }

      // Third request should be rate limited
      const result = await limitedGateway.process({
        id: randomUUID(),
        timestamp: Date.now(),
        channel: "telegram",
        userId,
        content: "Message 3",
        metadata: {},
      });

      expect(result.status).toBe("rate_limited");
      await limitedGateway.shutdown();
    });
  });

  describe("Session Management", () => {
    it("should create a session for new user", () => {
      const message = createTestMessage("Hello!", "new-user-123");
      const session = orchestrator.getSessionForMessage(message);

      expect(session).toBeDefined();
      expect(session.userId).toBe("new-user-123");
      expect(session.channel).toBe("discord");
      expect(session.state).toBe("active");
    });

    it("should reuse session for same user", () => {
      const userId = `reuse-test-${randomUUID()}`;
      const message1 = createTestMessage("First message", userId);
      const message2 = createTestMessage("Second message", userId);

      const session1 = orchestrator.getSessionForMessage(message1);
      const session2 = orchestrator.getSessionForMessage(message2);

      expect(session1.id).toBe(session2.id);
    });

    it("should create separate sessions for different channels", () => {
      const userId = `multi-channel-${randomUUID()}`;
      const discordMessage = createTestMessage("Discord message", userId, "discord");
      const telegramMessage = createTestMessage("Telegram message", userId, "telegram");

      const discordSession = orchestrator.getSessionForMessage(discordMessage);
      const telegramSession = orchestrator.getSessionForMessage(telegramMessage);

      expect(discordSession.id).not.toBe(telegramSession.id);
      expect(discordSession.channel).toBe("discord");
      expect(telegramSession.channel).toBe("telegram");
    });
  });

  describe("Message Processing", () => {
    it("should process a simple text message", async () => {
      const message = createTestMessage("What is the weather like?", `user-${randomUUID()}`);

      const result = await orchestrator.processMessage(message);

      expect(result.success).toBe(true);
      expect(result.messageId).toBe(message.id);
      expect(result.sessionId).toBeDefined();
    });

    it("should track message count in session", async () => {
      const userId = `count-test-${randomUUID()}`;
      const message1 = createTestMessage("Message 1", userId);
      const message2 = createTestMessage("Message 2", userId);

      await orchestrator.processMessage(message1);
      await orchestrator.processMessage(message2);

      const session = orchestrator.getSessionForMessage(message1);
      expect(session.messageCount).toBeGreaterThanOrEqual(2);
    });
  });

  describe("System Health", () => {
    it("should report system health", () => {
      const health = orchestrator.getSystemHealth();

      expect(health.mode).toBeDefined();
      expect(["full", "degraded", "minimal", "emergency"]).toContain(health.mode);
      expect(health.components).toBeInstanceOf(Array);
      expect(health.lastTransition).toBeGreaterThan(0);
    });

    it("should report orchestrator stats", () => {
      const stats = orchestrator.getStats();

      expect(stats.uptime).toBeGreaterThan(0);
      expect(stats.activeSessions).toBeGreaterThanOrEqual(0);
      expect(stats.totalMessages).toBeGreaterThanOrEqual(0);
      expect(stats.memoryUsage.heapUsed).toBeGreaterThan(0);
    });
  });

  describe("Event System", () => {
    it("should emit events for message processing", async () => {
      const events: string[] = [];
      const unsubscribe = orchestrator.onEvent((event) => {
        events.push(event.type);
      });

      const message = createTestMessage("Test event emission", `event-test-${randomUUID()}`);
      await orchestrator.processMessage(message);

      unsubscribe();

      expect(events).toContain("message_received");
    });
  });
});
