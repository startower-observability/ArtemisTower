/**
 * Core Utils Tests
 *
 * Tests for core utility functions.
 */

import { describe, expect, test } from "bun:test";
import {
  err,
  generateId,
  hmacSha256,
  ok,
  redactSecrets,
  retry,
  safeJsonParse,
  sha256,
  sleep,
  timestamp,
} from "../src/utils/index.js";

describe("Result helpers", () => {
  describe("ok", () => {
    test("creates successful result", () => {
      const result = ok("success");
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.value).toBe("success");
      }
    });

    test("works with different types", () => {
      const numResult = ok(42);
      expect(numResult.ok).toBe(true);
      if (numResult.ok) {
        expect(numResult.value).toBe(42);
      }

      const objResult = ok({ name: "test" });
      expect(objResult.ok).toBe(true);
      if (objResult.ok) {
        expect(objResult.value.name).toBe("test");
      }
    });
  });

  describe("err", () => {
    test("creates error result", () => {
      const result = err(new Error("failed"));
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.message).toBe("failed");
      }
    });

    test("works with string errors", () => {
      const result = err("something went wrong");
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error).toBe("something went wrong");
      }
    });
  });
});

describe("generateId", () => {
  test("generates valid UUID", () => {
    const id = generateId();
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);
  });

  test("generates unique IDs", () => {
    const ids = new Set<string>();
    for (let i = 0; i < 100; i++) {
      ids.add(generateId());
    }
    expect(ids.size).toBe(100);
  });
});

describe("timestamp", () => {
  test("returns current time in milliseconds", () => {
    const before = Date.now();
    const ts = timestamp();
    const after = Date.now();

    expect(ts).toBeGreaterThanOrEqual(before);
    expect(ts).toBeLessThanOrEqual(after);
  });
});

describe("sha256", () => {
  test("hashes string correctly", async () => {
    const hash = await sha256("hello");
    // Known SHA-256 hash of "hello"
    expect(hash).toBe("2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824");
  });

  test("produces consistent results", async () => {
    const hash1 = await sha256("test data");
    const hash2 = await sha256("test data");
    expect(hash1).toBe(hash2);
  });

  test("different inputs produce different hashes", async () => {
    const hash1 = await sha256("input1");
    const hash2 = await sha256("input2");
    expect(hash1).not.toBe(hash2);
  });

  test("produces 64 character hex string", async () => {
    const hash = await sha256("anything");
    expect(hash.length).toBe(64);
    expect(hash).toMatch(/^[0-9a-f]+$/);
  });
});

describe("hmacSha256", () => {
  test("creates valid HMAC signature", async () => {
    const signature = await hmacSha256("message", "secret");
    expect(signature.length).toBe(64);
    expect(signature).toMatch(/^[0-9a-f]+$/);
  });

  test("same inputs produce same signature", async () => {
    const sig1 = await hmacSha256("data", "key");
    const sig2 = await hmacSha256("data", "key");
    expect(sig1).toBe(sig2);
  });

  test("different keys produce different signatures", async () => {
    const sig1 = await hmacSha256("data", "key1");
    const sig2 = await hmacSha256("data", "key2");
    expect(sig1).not.toBe(sig2);
  });
});

describe("safeJsonParse", () => {
  test("parses valid JSON", () => {
    const result = safeJsonParse<{ name: string }>('{"name": "test"}');
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.name).toBe("test");
    }
  });

  test("returns error for invalid JSON", () => {
    const result = safeJsonParse("not json");
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toBeInstanceOf(Error);
    }
  });

  test("parses arrays", () => {
    const result = safeJsonParse<number[]>("[1, 2, 3]");
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value).toEqual([1, 2, 3]);
    }
  });

  test("parses primitives", () => {
    const numResult = safeJsonParse<number>("42");
    expect(numResult.ok).toBe(true);
    if (numResult.ok) {
      expect(numResult.value).toBe(42);
    }

    const boolResult = safeJsonParse<boolean>("true");
    expect(boolResult.ok).toBe(true);
    if (boolResult.ok) {
      expect(boolResult.value).toBe(true);
    }
  });
});

describe("sleep", () => {
  test("delays for specified time", async () => {
    const start = Date.now();
    await sleep(50);
    const elapsed = Date.now() - start;

    expect(elapsed).toBeGreaterThanOrEqual(45); // Allow some tolerance
    expect(elapsed).toBeLessThan(100);
  });

  test("resolves with undefined", async () => {
    const result = await sleep(1);
    expect(result).toBeUndefined();
  });
});

describe("retry", () => {
  test("returns result on first success", async () => {
    let attempts = 0;
    const result = await retry(async () => {
      attempts++;
      return "success";
    });

    expect(result).toBe("success");
    expect(attempts).toBe(1);
  });

  test("retries on failure", async () => {
    let attempts = 0;
    const result = await retry(
      async () => {
        attempts++;
        if (attempts < 3) {
          throw new Error("fail");
        }
        return "success";
      },
      { maxAttempts: 5, initialDelayMs: 10 }
    );

    expect(result).toBe("success");
    expect(attempts).toBe(3);
  });

  test("throws after max attempts", async () => {
    let attempts = 0;
    try {
      await retry(
        async () => {
          attempts++;
          throw new Error("always fails");
        },
        { maxAttempts: 3, initialDelayMs: 10 }
      );
      expect(true).toBe(false); // Should not reach
    } catch (error) {
      expect((error as Error).message).toBe("always fails");
    }

    expect(attempts).toBe(3);
  });

  test("uses exponential backoff", async () => {
    const delays: number[] = [];
    let lastTime = Date.now();
    let attempts = 0;

    try {
      await retry(
        async () => {
          const now = Date.now();
          if (attempts > 0) {
            delays.push(now - lastTime);
          }
          lastTime = now;
          attempts++;
          throw new Error("fail");
        },
        { maxAttempts: 4, initialDelayMs: 20, backoffMultiplier: 2 }
      );
    } catch {
      // expected
    }

    // Check delays are increasing (with some tolerance)
    expect(delays[0]).toBeGreaterThanOrEqual(15);
    const delay0 = delays[0] ?? 0;
    const delay1 = delays[1] ?? 0;
    const delay2 = delays[2] ?? 0;
    expect(delay1).toBeGreaterThan(delay0);
    if (delays[2]) {
      expect(delay2).toBeGreaterThan(delay1);
    }
  });

  test("respects maxDelayMs", async () => {
    const delays: number[] = [];
    let lastTime = Date.now();
    let attempts = 0;

    try {
      await retry(
        async () => {
          const now = Date.now();
          if (attempts > 0) {
            delays.push(now - lastTime);
          }
          lastTime = now;
          attempts++;
          throw new Error("fail");
        },
        {
          maxAttempts: 5,
          initialDelayMs: 50,
          backoffMultiplier: 10,
          maxDelayMs: 100,
        }
      );
    } catch {
      // expected
    }

    // All delays should be capped at maxDelayMs (with tolerance)
    for (const delay of delays) {
      expect(delay).toBeLessThanOrEqual(150);
    }
  });
});

describe("redactSecrets", () => {
  test("redacts OpenAI API keys", () => {
    const text = "My key is sk-1234567890abcdefghijklmnop";
    const redacted = redactSecrets(text);
    expect(redacted).toBe("My key is [REDACTED]");
  });

  test("redacts Anthropic API keys", () => {
    // The pattern requires sk-ant- followed by alphanumeric chars
    const text = "Using sk-ant-abcdefghijklmnopqrstuvwxyz";
    const redacted = redactSecrets(text);
    expect(redacted).toBe("Using [REDACTED]");
  });

  test("redacts GitHub PAT tokens", () => {
    // GitHub PAT pattern: github_pat_[a-zA-Z0-9_]{22,}
    const text = "github_pat_abcdefghijklmnopqrstuvwx";
    const redacted = redactSecrets(text);
    expect(redacted).toBe("[REDACTED]");
  });

  test("redacts GitHub tokens (ghp format)", () => {
    // ghp_ tokens are 36 chars after prefix
    const text = "ghp_abcdefghijklmnopqrstuvwxyz0123456789";
    const redacted = redactSecrets(text);
    expect(redacted).toBe("[REDACTED]");
  });

  test("redacts generic API key patterns", () => {
    const text = 'api_key: "my_secret_key_value_123456"';
    const redacted = redactSecrets(text);
    expect(redacted).toContain("[REDACTED]");
    expect(redacted).not.toContain("my_secret_key_value_123456");
  });

  test("handles multiple OpenAI-style secrets in same text", () => {
    const text = "Keys: sk-12345678901234567890123456 and sk-abcdefghijklmnopqrstuvwxyz";
    const redacted = redactSecrets(text);
    expect(redacted.match(/\[REDACTED\]/g)?.length).toBe(2);
  });

  test("leaves normal text unchanged", () => {
    const text = "This is a normal message without any secrets.";
    const redacted = redactSecrets(text);
    expect(redacted).toBe(text);
  });
});
