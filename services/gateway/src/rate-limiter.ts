/**
 * @artemis/gateway - Rate Limiter
 *
 * Token bucket rate limiting implementation.
 * Supports per-user and per-channel limits with burst allowance.
 */

import type {
  GatewayChannel,
  RateLimitConfig,
  RateLimitEntry,
  SecurityViolation,
  UserId,
} from "./types.js";

export interface RateLimiter {
  /**
   * Check if request is allowed
   */
  check(userId: UserId, channel: GatewayChannel): RateLimitResult;

  /**
   * Consume a token (after allowing request)
   */
  consume(userId: UserId, channel: GatewayChannel): void;

  /**
   * Get current limit status for a user
   */
  getStatus(userId: UserId, channel: GatewayChannel): RateLimitStatus;

  /**
   * Reset limits for a user
   */
  reset(userId: UserId, channel?: GatewayChannel): void;

  /**
   * Set custom limits for a user
   */
  setUserLimit(userId: UserId, config: RateLimitConfig): void;

  /**
   * Clear all entries (for cleanup)
   */
  clear(): void;
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  resetAt: number; // Timestamp when limit resets
  violation?: SecurityViolation;
}

export interface RateLimitStatus {
  tokens: number;
  maxTokens: number;
  requestCount: number;
  maxRequests: number;
  windowResetAt: number;
  burstAvailable: number;
}

/**
 * Create a rate limiter instance
 */
export function createRateLimiter(
  defaultConfig: RateLimitConfig,
  channelConfigs?: Partial<Record<GatewayChannel, RateLimitConfig>>
): RateLimiter {
  // Store entries by composite key: userId:channel
  const entries = new Map<string, RateLimitEntry>();
  const userConfigs = new Map<UserId, RateLimitConfig>();

  function getKey(userId: UserId, channel: GatewayChannel): string {
    return `${userId}:${channel}`;
  }

  function getConfig(userId: UserId, channel: GatewayChannel): RateLimitConfig {
    // Priority: user-specific > channel-specific > default
    const userConfig = userConfigs.get(userId);
    if (userConfig) {
      return userConfig;
    }
    const channelConfig = channelConfigs?.[channel];
    if (channelConfig) {
      return channelConfig;
    }
    return defaultConfig;
  }

  function getOrCreateEntry(userId: UserId, channel: GatewayChannel): RateLimitEntry {
    const key = getKey(userId, channel);
    const existing = entries.get(key);
    const config = getConfig(userId, channel);
    const now = Date.now();

    if (existing) {
      // Refill tokens based on time elapsed
      const elapsed = now - existing.lastRefill;
      const tokensPerMs = config.maxRequests / config.windowMs;
      const newTokens = Math.min(config.maxRequests, existing.tokens + elapsed * tokensPerMs);

      // Check if we need to reset the window
      if (now - existing.windowStart >= config.windowMs) {
        return {
          tokens: newTokens,
          lastRefill: now,
          requestCount: 0,
          windowStart: now,
        };
      }

      return {
        tokens: newTokens,
        lastRefill: now,
        requestCount: existing.requestCount,
        windowStart: existing.windowStart,
      };
    }

    // New entry
    return {
      tokens: config.maxRequests,
      lastRefill: now,
      requestCount: 0,
      windowStart: now,
    };
  }

  return {
    check(userId: UserId, channel: GatewayChannel): RateLimitResult {
      const config = getConfig(userId, channel);
      const entry = getOrCreateEntry(userId, channel);
      const key = getKey(userId, channel);

      // Update entry in map
      entries.set(key, entry);

      // Check if we have tokens available
      const burstLimit = config.burstLimit ?? 0;
      const effectiveLimit = config.maxRequests + burstLimit;

      if (entry.tokens < 1) {
        // Calculate when tokens will be available
        const tokensPerMs = config.maxRequests / config.windowMs;
        const msUntilToken = Math.ceil((1 - entry.tokens) / tokensPerMs);

        return {
          allowed: false,
          remaining: 0,
          resetAt: Date.now() + msUntilToken,
          violation: {
            type: "rate_limit_exceeded",
            severity: "medium",
            message: `Rate limit exceeded. Try again in ${Math.ceil(msUntilToken / 1000)} seconds.`,
            details: {
              userId,
              channel,
              windowMs: config.windowMs,
              maxRequests: config.maxRequests,
              requestCount: entry.requestCount,
            },
          },
        };
      }

      // Check window-based limit
      if (entry.requestCount >= effectiveLimit) {
        const resetAt = entry.windowStart + config.windowMs;

        return {
          allowed: false,
          remaining: 0,
          resetAt,
          violation: {
            type: "rate_limit_exceeded",
            severity: "medium",
            message: `Request limit exceeded. Resets at ${new Date(resetAt).toISOString()}.`,
            details: {
              userId,
              channel,
              windowMs: config.windowMs,
              maxRequests: effectiveLimit,
              requestCount: entry.requestCount,
            },
          },
        };
      }

      return {
        allowed: true,
        remaining: Math.floor(entry.tokens) - 1,
        resetAt: entry.windowStart + config.windowMs,
      };
    },

    consume(userId: UserId, channel: GatewayChannel): void {
      const key = getKey(userId, channel);
      const entry = entries.get(key);

      if (entry) {
        entries.set(key, {
          ...entry,
          tokens: Math.max(0, entry.tokens - 1),
          requestCount: entry.requestCount + 1,
        });
      }
    },

    getStatus(userId: UserId, channel: GatewayChannel): RateLimitStatus {
      const config = getConfig(userId, channel);
      const entry = getOrCreateEntry(userId, channel);
      const burstLimit = config.burstLimit ?? 0;

      return {
        tokens: Math.floor(entry.tokens),
        maxTokens: config.maxRequests,
        requestCount: entry.requestCount,
        maxRequests: config.maxRequests + burstLimit,
        windowResetAt: entry.windowStart + config.windowMs,
        burstAvailable: Math.max(
          0,
          burstLimit - Math.max(0, entry.requestCount - config.maxRequests)
        ),
      };
    },

    reset(userId: UserId, channel?: GatewayChannel): void {
      if (channel) {
        entries.delete(getKey(userId, channel));
      } else {
        // Reset all channels for this user
        for (const key of entries.keys()) {
          if (key.startsWith(`${userId}:`)) {
            entries.delete(key);
          }
        }
      }
    },

    setUserLimit(userId: UserId, config: RateLimitConfig): void {
      userConfigs.set(userId, config);
    },

    clear(): void {
      entries.clear();
      userConfigs.clear();
    },
  };
}
