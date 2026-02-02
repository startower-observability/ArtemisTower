/**
 * Circuit Breaker Tests
 *
 * Tests for the circuit breaker pattern implementation.
 */

import { beforeEach, describe, expect, test } from "bun:test";
import {
  type CircuitBreaker,
  CircuitOpenError,
  createCircuitBreaker,
  createCircuitBreakerGroup,
  withCircuitBreaker,
} from "../src/utils/circuit-breaker.js";

describe("CircuitBreaker", () => {
  let breaker: CircuitBreaker;

  beforeEach(() => {
    breaker = createCircuitBreaker({
      name: "test-circuit",
      failureThreshold: 3,
      successThreshold: 2,
      resetTimeoutMs: 100, // Short timeout for tests
      requestTimeoutMs: 50,
    });
  });

  describe("initial state", () => {
    test("starts in closed state", () => {
      expect(breaker.getState()).toBe("closed");
    });

    test("starts with zero stats", () => {
      const stats = breaker.getStats();
      expect(stats.failures).toBe(0);
      expect(stats.successes).toBe(0);
      expect(stats.totalRequests).toBe(0);
    });

    test("allows requests in closed state", () => {
      expect(breaker.isAllowed()).toBe(true);
    });
  });

  describe("successful requests", () => {
    test("executes function and returns result", async () => {
      const result = await breaker.execute(async () => "success");
      expect(result).toBe("success");
    });

    test("increments success counters", async () => {
      await breaker.execute(async () => "ok");
      const stats = breaker.getStats();
      expect(stats.totalRequests).toBe(1);
      expect(stats.totalSuccesses).toBe(1);
    });

    test("resets failure count on success", async () => {
      // Cause 2 failures (not enough to open)
      for (let i = 0; i < 2; i++) {
        try {
          await breaker.execute(async () => {
            throw new Error("fail");
          });
        } catch {
          // expected
        }
      }

      // Success should reset failure count
      await breaker.execute(async () => "ok");

      // 2 more failures should not open circuit
      for (let i = 0; i < 2; i++) {
        try {
          await breaker.execute(async () => {
            throw new Error("fail");
          });
        } catch {
          // expected
        }
      }

      expect(breaker.getState()).toBe("closed");
    });
  });

  describe("failure handling", () => {
    test("opens circuit after failure threshold", async () => {
      for (let i = 0; i < 3; i++) {
        try {
          await breaker.execute(async () => {
            throw new Error("test error");
          });
        } catch {
          // expected
        }
      }

      expect(breaker.getState()).toBe("open");
    });

    test("throws CircuitOpenError when open", async () => {
      // Open the circuit
      for (let i = 0; i < 3; i++) {
        try {
          await breaker.execute(async () => {
            throw new Error("fail");
          });
        } catch {
          // expected
        }
      }

      // Next request should throw CircuitOpenError
      try {
        await breaker.execute(async () => "should not run");
        expect(true).toBe(false); // Should not reach here
      } catch (error) {
        expect(error).toBeInstanceOf(CircuitOpenError);
        expect((error as CircuitOpenError).circuitName).toBe("test-circuit");
      }
    });

    test("does not allow requests when open", async () => {
      // Open the circuit
      for (let i = 0; i < 3; i++) {
        try {
          await breaker.execute(async () => {
            throw new Error("fail");
          });
        } catch {
          // expected
        }
      }

      expect(breaker.isAllowed()).toBe(false);
    });
  });

  describe("half-open state", () => {
    test("transitions to half-open after reset timeout", async () => {
      // Open the circuit
      for (let i = 0; i < 3; i++) {
        try {
          await breaker.execute(async () => {
            throw new Error("fail");
          });
        } catch {
          // expected
        }
      }

      expect(breaker.getState()).toBe("open");

      // Wait for reset timeout
      await new Promise((resolve) => setTimeout(resolve, 150));

      expect(breaker.getState()).toBe("half_open");
    });

    test("closes on success threshold in half-open", async () => {
      // Open and wait for half-open
      for (let i = 0; i < 3; i++) {
        try {
          await breaker.execute(async () => {
            throw new Error("fail");
          });
        } catch {
          // expected
        }
      }

      await new Promise((resolve) => setTimeout(resolve, 150));
      expect(breaker.getState()).toBe("half_open");

      // 2 successes should close it
      await breaker.execute(async () => "ok");
      await breaker.execute(async () => "ok");

      expect(breaker.getState()).toBe("closed");
    });

    test("opens immediately on failure in half-open", async () => {
      // Open and wait for half-open
      for (let i = 0; i < 3; i++) {
        try {
          await breaker.execute(async () => {
            throw new Error("fail");
          });
        } catch {
          // expected
        }
      }

      await new Promise((resolve) => setTimeout(resolve, 150));
      expect(breaker.getState()).toBe("half_open");

      // One failure should open it again
      try {
        await breaker.execute(async () => {
          throw new Error("fail again");
        });
      } catch {
        // expected
      }

      expect(breaker.getState()).toBe("open");
    });
  });

  describe("manual controls", () => {
    test("forceState changes state", () => {
      breaker.forceState("open");
      expect(breaker.getState()).toBe("open");

      breaker.forceState("half_open");
      expect(breaker.getState()).toBe("half_open");

      breaker.forceState("closed");
      expect(breaker.getState()).toBe("closed");
    });

    test("reset clears all state", async () => {
      // Create some state
      for (let i = 0; i < 3; i++) {
        try {
          await breaker.execute(async () => {
            throw new Error("fail");
          });
        } catch {
          // expected
        }
      }

      expect(breaker.getState()).toBe("open");

      breaker.reset();

      expect(breaker.getState()).toBe("closed");
      const stats = breaker.getStats();
      expect(stats.totalRequests).toBe(0);
      expect(stats.totalFailures).toBe(0);
    });

    test("recordSuccess manually records success", () => {
      breaker.recordSuccess();
      const stats = breaker.getStats();
      expect(stats.totalSuccesses).toBe(1);
    });

    test("recordFailure manually records failure", () => {
      breaker.recordFailure();
      breaker.recordFailure();
      breaker.recordFailure();
      expect(breaker.getState()).toBe("open");
    });
  });

  describe("timeout handling", () => {
    test("counts timeout as failure by default", async () => {
      const slowBreaker = createCircuitBreaker({
        name: "slow-test",
        failureThreshold: 1,
        requestTimeoutMs: 10,
      });

      try {
        await slowBreaker.execute(async () => {
          await new Promise((resolve) => setTimeout(resolve, 100));
          return "should timeout";
        });
      } catch (error) {
        expect((error as Error).message).toContain("timeout");
      }

      expect(slowBreaker.getState()).toBe("open");
    });
  });

  describe("callbacks", () => {
    test("calls onStateChange when state changes", async () => {
      const stateChanges: string[] = [];

      const callbackBreaker = createCircuitBreaker({
        name: "callback-test",
        failureThreshold: 2,
        onStateChange: (state, prev) => {
          stateChanges.push(`${prev} -> ${state}`);
        },
      });

      // Trigger state change
      for (let i = 0; i < 2; i++) {
        try {
          await callbackBreaker.execute(async () => {
            throw new Error("fail");
          });
        } catch {
          // expected
        }
      }

      expect(stateChanges).toContain("closed -> open");
    });

    test("calls onFailure on each failure", async () => {
      let failureCount = 0;

      const callbackBreaker = createCircuitBreaker({
        name: "failure-callback-test",
        failureThreshold: 5,
        onFailure: () => {
          failureCount++;
        },
      });

      for (let i = 0; i < 3; i++) {
        try {
          await callbackBreaker.execute(async () => {
            throw new Error("fail");
          });
        } catch {
          // expected
        }
      }

      expect(failureCount).toBe(3);
    });

    test("calls onSuccess on each success", async () => {
      let successCount = 0;

      const callbackBreaker = createCircuitBreaker({
        name: "success-callback-test",
        failureThreshold: 5,
        onSuccess: () => {
          successCount++;
        },
      });

      await callbackBreaker.execute(async () => "ok");
      await callbackBreaker.execute(async () => "ok");

      expect(successCount).toBe(2);
    });
  });
});

describe("CircuitBreakerGroup", () => {
  test("creates and returns circuit breakers by name", () => {
    const group = createCircuitBreakerGroup({
      failureThreshold: 3,
    });

    const breaker1 = group.get("service-a");
    const breaker2 = group.get("service-b");
    const breaker1Again = group.get("service-a");

    expect(breaker1).toBeDefined();
    expect(breaker2).toBeDefined();
    expect(breaker1).toBe(breaker1Again); // Same instance
    expect(breaker1).not.toBe(breaker2); // Different instances
  });

  test("isHealthy returns true when all circuits closed", () => {
    const group = createCircuitBreakerGroup({
      failureThreshold: 3,
    });

    group.get("service-a");
    group.get("service-b");

    expect(group.isHealthy()).toBe(true);
  });

  test("isHealthy returns false when any circuit open", async () => {
    const group = createCircuitBreakerGroup({
      failureThreshold: 2,
    });

    const breaker = group.get("failing-service");

    // Open the circuit
    for (let i = 0; i < 2; i++) {
      try {
        await breaker.execute(async () => {
          throw new Error("fail");
        });
      } catch {
        // expected
      }
    }

    expect(group.isHealthy()).toBe(false);
  });

  test("getAllStats returns stats for all circuits", () => {
    const group = createCircuitBreakerGroup({
      failureThreshold: 3,
    });

    group.get("service-a");
    group.get("service-b");
    group.get("service-c");

    const stats = group.getAllStats();
    expect(stats.length).toBe(3);
  });

  test("resetAll resets all circuits", async () => {
    const group = createCircuitBreakerGroup({
      failureThreshold: 2,
    });

    const breaker = group.get("test-service");

    // Open the circuit
    for (let i = 0; i < 2; i++) {
      try {
        await breaker.execute(async () => {
          throw new Error("fail");
        });
      } catch {
        // expected
      }
    }

    expect(breaker.getState()).toBe("open");

    group.resetAll();

    expect(breaker.getState()).toBe("closed");
  });
});

describe("withCircuitBreaker", () => {
  test("wraps function with circuit breaker", async () => {
    const breaker = createCircuitBreaker({
      name: "wrapper-test",
      failureThreshold: 3,
    });

    const fn = async (x: number, y: number) => x + y;
    const wrapped = withCircuitBreaker(fn, breaker);

    const result = await wrapped(2, 3);
    expect(result).toBe(5);
  });

  test("wrapped function respects circuit state", async () => {
    const breaker = createCircuitBreaker({
      name: "wrapper-state-test",
      failureThreshold: 2,
    });

    const failingFn = async () => {
      throw new Error("always fails");
    };
    const wrapped = withCircuitBreaker(failingFn, breaker);

    // Trigger failures
    try {
      await wrapped();
    } catch {
      // expected
    }
    try {
      await wrapped();
    } catch {
      // expected
    }

    // Now circuit is open
    expect(breaker.getState()).toBe("open");

    try {
      await wrapped();
      expect(true).toBe(false); // Should not reach
    } catch (error) {
      expect(error).toBeInstanceOf(CircuitOpenError);
    }
  });
});
