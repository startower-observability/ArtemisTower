/**
 * Rate Limiter Tests
 *
 * Tests for token bucket rate limiting.
 */

import { beforeEach, describe, expect, test } from "bun:test";
import { type RateLimiter, createRateLimiter } from "../src/rate-limiter.js";
import type { RateLimitConfig } from "../src/types.js";

describe("RateLimiter", () => {
  let limiter: RateLimiter;
  const defaultConfig: RateLimitConfig = {
    windowMs: 60_000,
    maxRequests: 10,
    burstLimit: 5,
  };

  beforeEach(() => {
    limiter = createRateLimiter(defaultConfig);
  });

  describe("basic rate limiting", () => {
    test("allows requests within limit", () => {
      const result = limiter.check("user1", "telegram");
      expect(result.allowed).toBe(true);
      expect(result.remaining).toBeGreaterThan(0);
    });

    test("consumes tokens on request", () => {
      const before = limiter.getStatus("user1", "telegram");
      limiter.check("user1", "telegram");
      limiter.consume("user1", "telegram");
      const after = limiter.getStatus("user1", "telegram");

      expect(after.requestCount).toBe(before.requestCount + 1);
    });

    test("blocks requests after limit exceeded", () => {
      // Consume all tokens
      for (let i = 0; i < 15; i++) {
        const result = limiter.check("user1", "telegram");
        if (result.allowed) {
          limiter.consume("user1", "telegram");
        }
      }

      const result = limiter.check("user1", "telegram");
      expect(result.allowed).toBe(false);
      expect(result.violation).toBeDefined();
      expect(result.violation?.type).toBe("rate_limit_exceeded");
    });

    test("provides violation details when blocked", () => {
      // Exhaust the limit
      for (let i = 0; i < 20; i++) {
        const result = limiter.check("user1", "telegram");
        if (result.allowed) {
          limiter.consume("user1", "telegram");
        }
      }

      const result = limiter.check("user1", "telegram");
      expect(result.violation).toBeDefined();
      expect(result.violation?.severity).toBeDefined();
      expect(result.violation?.message).toContain("Rate limit");
    });
  });

  describe("burst handling", () => {
    test("allows burst up to limit", () => {
      // Should allow burstLimit (5) immediate requests
      for (let i = 0; i < 5; i++) {
        const result = limiter.check("user1", "telegram");
        expect(result.allowed).toBe(true);
        limiter.consume("user1", "telegram");
      }
    });
  });

  describe("user isolation", () => {
    test("tracks different users separately", () => {
      // Exhaust user1's limit
      for (let i = 0; i < 20; i++) {
        const result = limiter.check("user1", "telegram");
        if (result.allowed) {
          limiter.consume("user1", "telegram");
        }
      }

      // user2 should still be able to make requests
      const result = limiter.check("user2", "telegram");
      expect(result.allowed).toBe(true);
    });

    test("tracks different channels separately", () => {
      // Exhaust telegram limit
      for (let i = 0; i < 20; i++) {
        const result = limiter.check("user1", "telegram");
        if (result.allowed) {
          limiter.consume("user1", "telegram");
        }
      }

      // Discord channel should still be available
      const result = limiter.check("user1", "discord");
      expect(result.allowed).toBe(true);
    });
  });

  describe("channel-specific limits", () => {
    test("uses channel-specific config when provided", () => {
      const channelLimiter = createRateLimiter(defaultConfig, {
        cli: {
          windowMs: 60_000,
          maxRequests: 100, // Higher limit for CLI
          burstLimit: 20,
        },
      });

      const status = channelLimiter.getStatus("user1", "cli");
      // maxRequests in status = config.maxRequests + burstLimit
      expect(status.maxRequests).toBe(120);
      expect(status.maxTokens).toBe(100);
    });

    test("falls back to default for unconfigured channels", () => {
      const channelLimiter = createRateLimiter(defaultConfig, {
        cli: {
          windowMs: 60_000,
          maxRequests: 100,
          burstLimit: 20,
        },
      });

      const status = channelLimiter.getStatus("user1", "telegram");
      // Default config: maxRequests=10, burstLimit=5
      expect(status.maxRequests).toBe(15); // 10 + 5
      expect(status.maxTokens).toBe(10);
    });
  });

  describe("user-specific limits", () => {
    test("applies custom user limits", () => {
      limiter.setUserLimit("premium-user", {
        windowMs: 60_000,
        maxRequests: 100,
        burstLimit: 50,
      });

      const status = limiter.getStatus("premium-user", "telegram");
      // maxRequests = config.maxRequests + burstLimit
      expect(status.maxRequests).toBe(150);
      expect(status.maxTokens).toBe(100);
    });

    test("user limit overrides channel limit", () => {
      const channelLimiter = createRateLimiter(defaultConfig, {
        telegram: {
          windowMs: 60_000,
          maxRequests: 50,
          burstLimit: 10,
        },
      });

      channelLimiter.setUserLimit("special-user", {
        windowMs: 60_000,
        maxRequests: 200,
        burstLimit: 30,
      });

      const status = channelLimiter.getStatus("special-user", "telegram");
      expect(status.maxRequests).toBe(230); // 200 + 30
      expect(status.maxTokens).toBe(200);
    });
  });

  describe("status reporting", () => {
    test("returns accurate status", () => {
      const status = limiter.getStatus("user1", "telegram");

      // maxRequests = config.maxRequests + burstLimit = 10 + 5 = 15
      expect(status.maxRequests).toBe(15);
      expect(status.maxTokens).toBe(10);
      expect(status.requestCount).toBe(0);
      expect(status.tokens).toBeGreaterThan(0);
      expect(status.windowResetAt).toBeGreaterThan(Date.now());
    });

    test("updates status after consumption", () => {
      limiter.check("user1", "telegram");
      limiter.consume("user1", "telegram");
      limiter.check("user1", "telegram");
      limiter.consume("user1", "telegram");

      const status = limiter.getStatus("user1", "telegram");
      expect(status.requestCount).toBe(2);
    });
  });

  describe("reset functionality", () => {
    test("resets user for specific channel", () => {
      // Use some tokens
      for (let i = 0; i < 5; i++) {
        limiter.check("user1", "telegram");
        limiter.consume("user1", "telegram");
      }

      const beforeReset = limiter.getStatus("user1", "telegram");
      expect(beforeReset.requestCount).toBe(5);

      limiter.reset("user1", "telegram");

      const afterReset = limiter.getStatus("user1", "telegram");
      expect(afterReset.requestCount).toBe(0);
    });

    test("resets user for all channels", () => {
      // Use tokens on multiple channels
      limiter.check("user1", "telegram");
      limiter.consume("user1", "telegram");
      limiter.check("user1", "discord");
      limiter.consume("user1", "discord");

      limiter.reset("user1");

      const telegramStatus = limiter.getStatus("user1", "telegram");
      const discordStatus = limiter.getStatus("user1", "discord");

      expect(telegramStatus.requestCount).toBe(0);
      expect(discordStatus.requestCount).toBe(0);
    });
  });

  describe("clear functionality", () => {
    test("clears all entries", () => {
      // Create entries for multiple users
      limiter.check("user1", "telegram");
      limiter.consume("user1", "telegram");
      limiter.check("user2", "discord");
      limiter.consume("user2", "discord");

      limiter.clear();

      // New checks should show fresh state
      const status1 = limiter.getStatus("user1", "telegram");
      const status2 = limiter.getStatus("user2", "discord");

      expect(status1.requestCount).toBe(0);
      expect(status2.requestCount).toBe(0);
    });
  });

  describe("reset timing", () => {
    test("provides reset timestamp", () => {
      const result = limiter.check("user1", "telegram");
      expect(result.resetAt).toBeGreaterThan(Date.now());
    });
  });
});
