/**
 * @artemis/core - Circuit Breaker
 *
 * Implements the Circuit Breaker pattern for resilient external API calls.
 * Prevents cascading failures by failing fast when a service is unhealthy.
 *
 * States:
 * - CLOSED: Normal operation, requests pass through
 * - OPEN: Circuit tripped, requests fail immediately
 * - HALF_OPEN: Testing if service recovered, limited requests allowed
 */

export type CircuitState = "closed" | "open" | "half_open";

export interface CircuitBreakerOptions {
  /** Name for logging/identification */
  name: string;
  /** Number of failures before opening circuit (default: 5) */
  failureThreshold?: number;
  /** Number of successes in half-open to close circuit (default: 2) */
  successThreshold?: number;
  /** Time in ms to wait before trying half-open (default: 30000) */
  resetTimeoutMs?: number;
  /** Timeout for individual requests in ms (default: 10000) */
  requestTimeoutMs?: number;
  /** Whether to count timeouts as failures (default: true) */
  countTimeoutAsFailure?: boolean;
  /** Callback when state changes */
  onStateChange?: (state: CircuitState, previousState: CircuitState, name: string) => void;
  /** Callback on failure */
  onFailure?: (error: Error, name: string) => void;
  /** Callback on success */
  onSuccess?: (name: string) => void;
}

export interface CircuitBreakerStats {
  name: string;
  state: CircuitState;
  failures: number;
  successes: number;
  totalRequests: number;
  totalFailures: number;
  totalSuccesses: number;
  lastFailureTime: number | null;
  lastSuccessTime: number | null;
  lastStateChange: number;
}

export interface CircuitBreaker {
  /** Execute a function through the circuit breaker */
  execute<T>(fn: () => Promise<T>): Promise<T>;

  /** Get current circuit state */
  getState(): CircuitState;

  /** Get circuit statistics */
  getStats(): CircuitBreakerStats;

  /** Force the circuit to a specific state */
  forceState(state: CircuitState): void;

  /** Reset the circuit breaker to initial state */
  reset(): void;

  /** Check if circuit allows requests */
  isAllowed(): boolean;

  /** Record a manual success (for custom success detection) */
  recordSuccess(): void;

  /** Record a manual failure (for custom failure detection) */
  recordFailure(error?: Error): void;
}

export class CircuitOpenError extends Error {
  constructor(
    public readonly circuitName: string,
    public readonly resetAt: number
  ) {
    super(
      `Circuit breaker "${circuitName}" is OPEN. Retry after ${new Date(resetAt).toISOString()}`
    );
    this.name = "CircuitOpenError";
  }
}

/**
 * Create a circuit breaker instance
 */
export function createCircuitBreaker(options: CircuitBreakerOptions): CircuitBreaker {
  const {
    name,
    failureThreshold = 5,
    successThreshold = 2,
    resetTimeoutMs = 30_000,
    requestTimeoutMs = 10_000,
    countTimeoutAsFailure = true,
    onStateChange,
    onFailure,
    onSuccess,
  } = options;

  let state: CircuitState = "closed";
  let failures = 0;
  let successes = 0;
  let lastFailureTime: number | null = null;
  let lastSuccessTime: number | null = null;
  let lastStateChange = Date.now();
  let totalRequests = 0;
  let totalFailures = 0;
  let totalSuccesses = 0;

  function setState(newState: CircuitState): void {
    if (newState !== state) {
      const previousState = state;
      state = newState;
      lastStateChange = Date.now();

      // Reset counters on state change
      if (newState === "half_open") {
        successes = 0;
        failures = 0;
      } else if (newState === "closed") {
        failures = 0;
        successes = 0;
      }

      onStateChange?.(newState, previousState, name);
    }
  }

  function handleSuccess(): void {
    lastSuccessTime = Date.now();
    totalSuccesses++;

    if (state === "half_open") {
      successes++;
      if (successes >= successThreshold) {
        setState("closed");
      }
    } else if (state === "closed") {
      // Reset failure count on success in closed state
      failures = 0;
    }

    onSuccess?.(name);
  }

  function handleFailure(error: Error): void {
    lastFailureTime = Date.now();
    totalFailures++;
    failures++;

    if (state === "half_open") {
      // Any failure in half-open opens the circuit immediately
      setState("open");
    } else if (state === "closed") {
      if (failures >= failureThreshold) {
        setState("open");
      }
    }

    onFailure?.(error, name);
  }

  function shouldAttemptReset(): boolean {
    if (state !== "open") return false;
    return Date.now() - lastStateChange >= resetTimeoutMs;
  }

  function getResetTime(): number {
    return lastStateChange + resetTimeoutMs;
  }

  return {
    async execute<T>(fn: () => Promise<T>): Promise<T> {
      totalRequests++;

      // Check if we should transition from open to half-open
      if (state === "open") {
        if (shouldAttemptReset()) {
          setState("half_open");
        } else {
          throw new CircuitOpenError(name, getResetTime());
        }
      }

      // Execute the function with timeout
      try {
        const result = await Promise.race([
          fn(),
          new Promise<never>((_, reject) => {
            setTimeout(() => {
              reject(new Error(`Request timeout after ${requestTimeoutMs}ms`));
            }, requestTimeoutMs);
          }),
        ]);

        handleSuccess();
        return result;
      } catch (error) {
        const err = error instanceof Error ? error : new Error(String(error));

        // Check if this is a timeout and we should count it
        const isTimeout = err.message.includes("timeout");
        if (isTimeout && !countTimeoutAsFailure) {
          throw err;
        }

        handleFailure(err);
        throw err;
      }
    },

    getState(): CircuitState {
      // Check for automatic transition to half-open
      if (state === "open" && shouldAttemptReset()) {
        setState("half_open");
      }
      return state;
    },

    getStats(): CircuitBreakerStats {
      return {
        name,
        state,
        failures,
        successes,
        totalRequests,
        totalFailures,
        totalSuccesses,
        lastFailureTime,
        lastSuccessTime,
        lastStateChange,
      };
    },

    forceState(newState: CircuitState): void {
      setState(newState);
    },

    reset(): void {
      state = "closed";
      failures = 0;
      successes = 0;
      lastFailureTime = null;
      lastSuccessTime = null;
      lastStateChange = Date.now();
      totalRequests = 0;
      totalFailures = 0;
      totalSuccesses = 0;
    },

    isAllowed(): boolean {
      if (state === "closed") return true;
      if (state === "half_open") return true;
      if (state === "open" && shouldAttemptReset()) {
        setState("half_open");
        return true;
      }
      return false;
    },

    recordSuccess(): void {
      handleSuccess();
    },

    recordFailure(error?: Error): void {
      handleFailure(error ?? new Error("Manual failure recorded"));
    },
  };
}

/**
 * Create a group of circuit breakers for multiple services
 */
export interface CircuitBreakerGroup {
  /** Get or create a circuit breaker for a service */
  get(serviceName: string): CircuitBreaker;

  /** Check if all circuits are healthy */
  isHealthy(): boolean;

  /** Get stats for all circuits */
  getAllStats(): CircuitBreakerStats[];

  /** Reset all circuits */
  resetAll(): void;
}

export function createCircuitBreakerGroup(
  defaultOptions: Omit<CircuitBreakerOptions, "name">
): CircuitBreakerGroup {
  const breakers = new Map<string, CircuitBreaker>();

  return {
    get(serviceName: string): CircuitBreaker {
      let breaker = breakers.get(serviceName);
      if (!breaker) {
        breaker = createCircuitBreaker({
          ...defaultOptions,
          name: serviceName,
        });
        breakers.set(serviceName, breaker);
      }
      return breaker;
    },

    isHealthy(): boolean {
      for (const breaker of breakers.values()) {
        if (breaker.getState() === "open") {
          return false;
        }
      }
      return true;
    },

    getAllStats(): CircuitBreakerStats[] {
      return Array.from(breakers.values()).map((b) => b.getStats());
    },

    resetAll(): void {
      for (const breaker of breakers.values()) {
        breaker.reset();
      }
    },
  };
}

/**
 * Decorator function to wrap an async function with circuit breaker
 */
export function withCircuitBreaker<T extends unknown[], R>(
  fn: (...args: T) => Promise<R>,
  breaker: CircuitBreaker
): (...args: T) => Promise<R> {
  return async (...args: T): Promise<R> => {
    return breaker.execute(() => fn(...args));
  };
}
