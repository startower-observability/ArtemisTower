/**
 * Degraded Memory Service
 *
 * Wraps multiple backends and falls back when failures occur.
 */

export type MemoryBackendType = "vector" | "sqlite" | "memory";

export interface MemoryService {
  store(key: string, value: unknown, metadata?: Record<string, unknown>): Promise<void>;
  retrieve(key: string): Promise<unknown | null>;
  search(
    query: string,
    limit?: number
  ): Promise<Array<{ key: string; value: unknown; score: number }>>;
  delete(key: string): Promise<boolean>;
}

export interface DegradedMemoryConfig {
  primary: MemoryBackendType;
  fallbackChain: MemoryBackendType[];
  healthCheckIntervalMs: number;
  recoveryAttemptIntervalMs: number;
}

export interface DegradedMemoryEvents {
  onFallback?: (from: MemoryBackendType, to: MemoryBackendType, error: Error) => void;
  onRecovery?: (to: MemoryBackendType) => void;
  onHealthCheck?: (backend: MemoryBackendType, healthy: boolean) => void;
}

export interface DegradedMemoryService {
  store(key: string, value: unknown, metadata?: Record<string, unknown>): Promise<void>;
  retrieve(key: string): Promise<unknown | null>;
  search(
    query: string,
    limit?: number
  ): Promise<Array<{ key: string; value: unknown; score: number }>>;
  delete(key: string): Promise<boolean>;

  getCurrentBackend(): MemoryBackendType;
  getHealth(): {
    backend: MemoryBackendType;
    status: "healthy" | "degraded" | "down";
    fallbacksUsed: number;
  };
  forceRecovery(): Promise<boolean>;
}

type BackendStatus = "healthy" | "down";

type WriteRecord = {
  key: string;
  value: unknown;
  metadata: Record<string, unknown> | undefined;
};

class DegradedMemoryManager implements DegradedMemoryService {
  private readonly config: DegradedMemoryConfig;
  private readonly backends: Map<MemoryBackendType, MemoryService>;
  private readonly events: DegradedMemoryEvents | undefined;
  private readonly backendOrder: MemoryBackendType[];
  private readonly backendStatus = new Map<MemoryBackendType, BackendStatus>();
  private currentBackend: MemoryBackendType;
  private fallbacksUsed = 0;
  private healthCheckTimer: ReturnType<typeof setInterval> | null = null;
  private recoveryTimer: ReturnType<typeof setInterval> | null = null;
  private healthCheckRunning = false;
  private recoveryRunning = false;
  private lastRecoveryAttempt = 0;
  private readonly recentWrites: WriteRecord[] = [];
  private readonly maxRecentWrites = 100;

  constructor(
    config: DegradedMemoryConfig,
    backends: Map<MemoryBackendType, MemoryService>,
    events?: DegradedMemoryEvents
  ) {
    this.config = {
      ...config,
      healthCheckIntervalMs: config.healthCheckIntervalMs ?? 30000,
      recoveryAttemptIntervalMs: config.recoveryAttemptIntervalMs ?? 60000,
    };
    this.backends = backends;
    this.events = events;
    this.backendOrder = this.buildBackendOrder(this.config.primary, this.config.fallbackChain);

    this.initializeBackendStatus();
    this.currentBackend = this.selectInitialBackend();
    if (this.currentBackend !== this.config.primary) {
      this.fallbacksUsed = 1;
    }

    this.startHealthChecks();
    this.startRecoveryChecks();
  }

  getCurrentBackend(): MemoryBackendType {
    return this.currentBackend;
  }

  getHealth(): {
    backend: MemoryBackendType;
    status: "healthy" | "degraded" | "down";
    fallbacksUsed: number;
  } {
    const currentStatus = this.backendStatus.get(this.currentBackend);
    if (currentStatus === "down") {
      return {
        backend: this.currentBackend,
        status: "down",
        fallbacksUsed: this.fallbacksUsed,
      };
    }

    const status = this.currentBackend === this.config.primary ? "healthy" : "degraded";
    return {
      backend: this.currentBackend,
      status,
      fallbacksUsed: this.fallbacksUsed,
    };
  }

  async forceRecovery(): Promise<boolean> {
    const primary = this.config.primary;
    if (this.currentBackend === primary) return true;
    if (!this.backends.has(primary)) return false;

    const healthy = await this.checkHealth(primary);
    this.events?.onHealthCheck?.(primary, healthy);
    if (!healthy) return false;

    this.backendStatus.set(primary, "healthy");
    this.recoverToPrimary();
    return true;
  }

  async store(key: string, value: unknown, metadata?: Record<string, unknown>): Promise<void> {
    await this.executeWithFallback((service) => service.store(key, value, metadata), "store");

    if (this.currentBackend !== this.config.primary) {
      this.trackWrite({ key, value, metadata });
    }

    this.syncWriteToHealthyBackends({ key, value, metadata });
  }

  async retrieve(key: string): Promise<unknown | null> {
    return this.executeWithFallback((service) => service.retrieve(key), "retrieve");
  }

  async search(
    query: string,
    limit?: number
  ): Promise<Array<{ key: string; value: unknown; score: number }>> {
    return this.executeWithFallback((service) => service.search(query, limit), "search");
  }

  async delete(key: string): Promise<boolean> {
    return this.executeWithFallback((service) => service.delete(key), "delete");
  }

  private buildBackendOrder(
    primary: MemoryBackendType,
    fallbackChain: MemoryBackendType[]
  ): MemoryBackendType[] {
    const seen = new Set<MemoryBackendType>();
    const order: MemoryBackendType[] = [];

    const add = (backend: MemoryBackendType) => {
      if (seen.has(backend)) return;
      seen.add(backend);
      order.push(backend);
    };

    add(primary);
    for (const backend of fallbackChain) {
      add(backend);
    }

    return order;
  }

  private initializeBackendStatus(): void {
    for (const backend of this.backendOrder) {
      if (this.backends.has(backend)) {
        this.backendStatus.set(backend, "healthy");
      } else {
        this.backendStatus.set(backend, "down");
      }
    }
  }

  private selectInitialBackend(): MemoryBackendType {
    for (const backend of this.backendOrder) {
      if (this.isBackendAvailable(backend)) {
        return backend;
      }
    }

    throw new Error("No available memory backends");
  }

  private isBackendAvailable(backend: MemoryBackendType): boolean {
    if (!this.backends.has(backend)) return false;
    return this.backendStatus.get(backend) !== "down";
  }

  private async executeWithFallback<T>(
    operation: (service: MemoryService) => Promise<T>,
    name: string
  ): Promise<T> {
    let backend = this.currentBackend;
    let lastError: Error | null = null;

    for (;;) {
      if (!this.isBackendAvailable(backend)) {
        const nextBackend = this.findNextBackend(backend);
        if (!nextBackend) break;
        this.currentBackend = nextBackend;
        backend = nextBackend;
        continue;
      }

      const service = this.backends.get(backend);
      if (!service) {
        this.backendStatus.set(backend, "down");
        const nextBackend = this.findNextBackend(backend);
        if (!nextBackend) break;
        this.currentBackend = nextBackend;
        backend = nextBackend;
        continue;
      }

      try {
        return await operation(service);
      } catch (error) {
        const err = error instanceof Error ? error : new Error(String(error));
        lastError = err;
        const wasHealthy = this.backendStatus.get(backend) !== "down";
        this.backendStatus.set(backend, "down");

        const nextBackend = this.findNextBackend(backend);
        if (!nextBackend) break;

        if (wasHealthy) {
          this.switchToBackend(backend, nextBackend, err);
        } else {
          this.currentBackend = nextBackend;
        }

        backend = nextBackend;
      }
    }

    throw lastError ?? new Error(`No available memory backends for ${name}`);
  }

  private findNextBackend(current: MemoryBackendType): MemoryBackendType | null {
    const currentIndex = this.backendOrder.indexOf(current);
    for (let i = currentIndex + 1; i < this.backendOrder.length; i += 1) {
      const candidate = this.backendOrder[i];
      if (candidate && this.isBackendAvailable(candidate)) {
        return candidate;
      }
    }
    return null;
  }

  private switchToBackend(from: MemoryBackendType, to: MemoryBackendType, error: Error): void {
    if (from === to) return;

    this.currentBackend = to;
    if (to !== this.config.primary) {
      this.fallbacksUsed += 1;
    }

    console.warn(`[memory] Backend ${from} failed, falling back to ${to}: ${error.message}`);
    this.events?.onFallback?.(from, to, error);
  }

  private recoverToPrimary(): void {
    if (this.currentBackend === this.config.primary) return;

    this.currentBackend = this.config.primary;
    console.info(`[memory] Recovered to primary backend ${this.config.primary}.`);
    this.events?.onRecovery?.(this.config.primary);

    void this.replayRecentWrites();
  }

  private startHealthChecks(): void {
    if (this.healthCheckTimer) return;

    this.healthCheckTimer = setInterval(() => {
      void this.runHealthChecks();
    }, this.config.healthCheckIntervalMs);
  }

  private startRecoveryChecks(): void {
    if (this.recoveryTimer) return;

    this.recoveryTimer = setInterval(() => {
      void this.attemptRecovery();
    }, this.config.recoveryAttemptIntervalMs);
  }

  private async runHealthChecks(): Promise<void> {
    if (this.healthCheckRunning) return;
    this.healthCheckRunning = true;

    try {
      for (const backend of this.backendOrder) {
        if (this.backendStatus.get(backend) !== "down") continue;

        const healthy = await this.checkHealth(backend);
        this.events?.onHealthCheck?.(backend, healthy);

        if (healthy) {
          this.backendStatus.set(backend, "healthy");
        }
      }
    } finally {
      this.healthCheckRunning = false;
    }
  }

  private async attemptRecovery(): Promise<void> {
    if (this.recoveryRunning) return;
    if (this.currentBackend === this.config.primary) return;
    if (!this.backends.has(this.config.primary)) return;

    const now = Date.now();
    if (now - this.lastRecoveryAttempt < this.config.recoveryAttemptIntervalMs) return;

    this.recoveryRunning = true;
    this.lastRecoveryAttempt = now;

    try {
      const healthy = await this.checkHealth(this.config.primary);
      this.events?.onHealthCheck?.(this.config.primary, healthy);
      if (!healthy) return;

      this.backendStatus.set(this.config.primary, "healthy");
      this.recoverToPrimary();
    } finally {
      this.recoveryRunning = false;
    }
  }

  private trackWrite(write: WriteRecord): void {
    this.recentWrites.push(write);
    if (this.recentWrites.length > this.maxRecentWrites) {
      this.recentWrites.splice(0, this.recentWrites.length - this.maxRecentWrites);
    }
  }

  private async replayRecentWrites(): Promise<void> {
    if (this.recentWrites.length === 0) return;

    const primary = this.backends.get(this.config.primary);
    if (!primary) return;

    const writes = this.recentWrites.splice(0, this.recentWrites.length);
    for (const write of writes) {
      try {
        await primary.store(write.key, write.value, write.metadata);
      } catch {
        // Best effort replay.
      }
    }
  }

  private syncWriteToHealthyBackends(write: WriteRecord): void {
    for (const backend of this.backendOrder) {
      if (backend === this.currentBackend) continue;
      if (!this.isBackendAvailable(backend)) continue;

      const service = this.backends.get(backend);
      if (!service) continue;

      void service.store(write.key, write.value, write.metadata).catch(() => {
        // Best effort sync.
      });
    }
  }

  private async checkHealth(backend: MemoryBackendType): Promise<boolean> {
    try {
      const service = this.backends.get(backend);
      if (!service) return false;

      const testKey = "__health_check__";
      await service.store(testKey, { timestamp: Date.now() });
      const result = await service.retrieve(testKey);
      await service.delete(testKey);

      return result !== null;
    } catch {
      return false;
    }
  }
}

export function createDegradedMemoryService(
  config: DegradedMemoryConfig,
  backends: Map<MemoryBackendType, MemoryService>,
  events?: DegradedMemoryEvents
): DegradedMemoryService {
  return new DegradedMemoryManager(config, backends, events);
}
