/**
 * @artemis/sandbox - Pool
 *
 * Manages a pool of sandbox executors for efficient code execution.
 * Provides queuing, rate limiting, and resource management.
 */

import { randomUUID } from "node:crypto";
import { type DenoExecutor, createDenoExecutor } from "./executor.js";
import type {
  ExecutionRequest,
  PoolEvent,
  PoolEventHandler,
  PoolEvents,
  PoolStats,
  SandboxConfig,
  SandboxPoolConfig,
  SandboxResult,
} from "./types.js";
import { DEFAULT_SANDBOX_CONFIG } from "./types.js";

export interface SandboxPool {
  /**
   * Execute code string in the pool
   */
  execute(code: string, config?: Partial<SandboxConfig>): Promise<SandboxResult>;

  /**
   * Execute a file in the pool
   */
  executeFile(
    path: string,
    args?: string[],
    config?: Partial<SandboxConfig>
  ): Promise<SandboxResult>;

  /**
   * Execute a request
   */
  executeRequest(request: ExecutionRequest): Promise<SandboxResult>;

  /**
   * Get pool statistics
   */
  getStats(): PoolStats;

  /**
   * Check if the pool is available (Deno installed)
   */
  isAvailable(): Promise<boolean>;

  /**
   * Subscribe to pool events
   */
  onEvent(handler: PoolEventHandler): () => void;

  /**
   * Gracefully shutdown the pool
   */
  shutdown(): Promise<void>;
}

interface QueuedRequest {
  request: ExecutionRequest;
  resolve: (result: SandboxResult) => void;
  reject: (error: Error) => void;
  queuedAt: number;
}

interface WorkerHealth {
  id: string;
  startTime: number;
  lastActivity: number;
  status: "idle" | "busy" | "wedged" | "terminated";
  taskCount: number;
  failureCount: number;
  currentRequestId: string | undefined;
  currentTimeoutMs: number | undefined;
  currentExecutionId: string | undefined;
  currentIsolateId: string | undefined;
}

const DEFAULT_POOL_CONFIG: Required<SandboxPoolConfig> = {
  healthCheckIntervalMs: 5000,
  maxWorkerFailures: 3,
  enableHealthMonitoring: true,
};

/**
 * Create a sandbox pool instance
 */
export function createSandboxPool(
  maxConcurrent = 4,
  poolConfig: SandboxPoolConfig = {},
  events?: PoolEvents
): SandboxPool {
  const executor: DenoExecutor = createDenoExecutor();
  const eventHandlers = new Set<PoolEventHandler>();
  const queue: QueuedRequest[] = [];
  const workers = new Map<string, WorkerHealth>();
  const inFlightExecutions = new Map<
    string,
    { workerId: string; queued: QueuedRequest; startTime: number; timeoutMs: number | undefined }
  >();
  const config = { ...DEFAULT_POOL_CONFIG, ...poolConfig };

  let activeCount = 0;
  let isShuttingDown = false;
  let healthCheckInterval: ReturnType<typeof setInterval> | null = null;

  // Statistics
  const stats: PoolStats = {
    totalExecutions: 0,
    successfulExecutions: 0,
    failedExecutions: 0,
    timedOutExecutions: 0,
    averageDurationMs: 0,
    activeIsolates: 0,
    maxIsolates: maxConcurrent,
    uptime: Date.now(),
    activeWorkers: 0,
    idleWorkers: maxConcurrent,
    wedgedWorkers: 0,
    totalTasksCompleted: 0,
    totalTasksFailed: 0,
    avgTaskDurationMs: 0,
  };

  let totalDuration = 0;

  async function emitEvent(event: PoolEvent): Promise<void> {
    for (const handler of eventHandlers) {
      try {
        await handler(event);
      } catch {
        // Ignore handler errors
      }
    }
  }

  function recordExecution(durationMs: number, success: boolean, timedOut: boolean): void {
    stats.totalExecutions++;
    totalDuration += durationMs;
    stats.averageDurationMs = totalDuration / stats.totalExecutions;
    stats.avgTaskDurationMs = stats.averageDurationMs;

    if (success) {
      stats.successfulExecutions++;
      stats.totalTasksCompleted++;
    } else if (timedOut) {
      stats.timedOutExecutions++;
      stats.totalTasksFailed++;
    } else {
      stats.failedExecutions++;
      stats.totalTasksFailed++;
    }
  }

  function updateStats(result: SandboxResult): void {
    const timedOut = result.error?.includes("timed out") ?? false;
    recordExecution(result.durationMs, result.success, timedOut);
  }

  function createWorker(failureCount = 0): WorkerHealth {
    return {
      id: randomUUID(),
      startTime: 0,
      lastActivity: Date.now(),
      status: "idle",
      taskCount: 0,
      failureCount,
      currentRequestId: undefined,
      currentTimeoutMs: undefined,
      currentExecutionId: undefined,
      currentIsolateId: undefined,
    };
  }

  function getWorkerCounts(): {
    activeWorkers: number;
    idleWorkers: number;
    wedgedWorkers: number;
  } {
    let activeWorkers = 0;
    let idleWorkers = 0;
    let wedgedWorkers = 0;

    for (const worker of workers.values()) {
      if (worker.status === "busy") {
        activeWorkers++;
      } else if (worker.status === "idle") {
        idleWorkers++;
      } else if (worker.status === "wedged") {
        wedgedWorkers++;
      }
    }

    return { activeWorkers, idleWorkers, wedgedWorkers };
  }

  function replaceWorker(worker: WorkerHealth, reason: string): void {
    if (worker.failureCount >= config.maxWorkerFailures) {
      events?.onPoolDegraded?.(reason, getWorkerCounts().activeWorkers);
      return;
    }
    workers.delete(worker.id);
    const replacement = createWorker(worker.failureCount);
    workers.set(replacement.id, replacement);
    events?.onWorkerReplaced?.(worker.id, replacement.id);
  }

  function terminateWorker(workerId: string, reason: "wedged" | "crashed" | "terminated"): void {
    const worker = workers.get(workerId);
    if (!worker || worker.status === "terminated") {
      return;
    }

    worker.failureCount++;
    worker.lastActivity = Date.now();
    const isolateId = worker.currentIsolateId;

    if (worker.currentExecutionId) {
      const inFlight = inFlightExecutions.get(worker.currentExecutionId);
      if (inFlight) {
        const elapsed = Date.now() - worker.startTime;
        recordExecution(elapsed, false, false);
        inFlight.queued.reject(new Error("Execution terminated"));
        inFlightExecutions.delete(worker.currentExecutionId);
      }
      worker.currentExecutionId = undefined;
      worker.currentRequestId = undefined;
      worker.currentTimeoutMs = undefined;

      if (worker.status === "busy") {
        activeCount = Math.max(0, activeCount - 1);
        stats.activeIsolates = activeCount;
      }
    }

    if (reason === "wedged") {
      worker.status = "wedged";
    } else {
      worker.status = "terminated";
    }

    if (isolateId) {
      executor.terminate(isolateId);
    }
    worker.currentIsolateId = undefined;
    replaceWorker(worker, reason);
  }

  function startHealthCheck(): void {
    if (!config.enableHealthMonitoring) {
      return;
    }

    healthCheckInterval = setInterval(() => {
      const now = Date.now();
      for (const worker of workers.values()) {
        if (worker.status === "busy") {
          const timeoutMs = worker.currentTimeoutMs ?? DEFAULT_SANDBOX_CONFIG.timeout;
          const elapsed = now - worker.startTime;
          if (elapsed > timeoutMs * 2) {
            terminateWorker(worker.id, "wedged");
            events?.onWorkerWedged?.(worker.id, elapsed);
          }
        }
      }
    }, config.healthCheckIntervalMs);
  }

  async function processQueue(): Promise<void> {
    if (isShuttingDown || queue.length === 0 || activeCount >= maxConcurrent) {
      return;
    }

    const worker = Array.from(workers.values()).find((entry) => entry.status === "idle");
    if (!worker) {
      return;
    }

    const queued = queue.shift();
    if (!queued) return;

    activeCount++;
    stats.activeIsolates = activeCount;
    worker.status = "busy";
    worker.startTime = Date.now();
    worker.lastActivity = worker.startTime;
    worker.taskCount++;
    worker.currentRequestId = queued.request.id;
    worker.currentTimeoutMs = queued.request.config.timeout;
    worker.currentIsolateId = queued.request.config.isolateId ?? queued.request.id;
    const executionId = randomUUID();
    worker.currentExecutionId = executionId;
    inFlightExecutions.set(executionId, {
      workerId: worker.id,
      queued,
      startTime: worker.startTime,
      timeoutMs: worker.currentTimeoutMs,
    });

    try {
      const result = await executor.execute(queued.request);
      if (worker.currentExecutionId !== executionId) {
        return;
      }
      updateStats(result);
      queued.resolve(result);

      if (!result.success && !result.error?.includes("timed out") && result.exitCode < 0) {
        events?.onWorkerCrashed?.(worker.id, result.exitCode);
        worker.failureCount++;
        worker.status = "terminated";
        replaceWorker(worker, "crashed");
      }
    } catch (error) {
      if (worker.currentExecutionId !== executionId) {
        return;
      }
      queued.reject(error instanceof Error ? error : new Error("Execution failed"));
    } finally {
      if (worker.currentExecutionId === executionId) {
        inFlightExecutions.delete(executionId);
        worker.currentExecutionId = undefined;
        worker.currentRequestId = undefined;
        worker.currentTimeoutMs = undefined;
        worker.currentIsolateId = undefined;

        if (worker.status === "busy") {
          worker.status = "idle";
          worker.lastActivity = Date.now();
        }

        activeCount = Math.max(0, activeCount - 1);
        stats.activeIsolates = activeCount;

        // Process next in queue
        processQueue();
      }
    }
  }

  function enqueue(request: ExecutionRequest): Promise<SandboxResult> {
    return new Promise((resolve, reject) => {
      if (isShuttingDown) {
        reject(new Error("Pool is shutting down"));
        return;
      }

      queue.push({
        request,
        resolve,
        reject,
        queuedAt: Date.now(),
      });

      // Try to process immediately
      processQueue();
    });
  }

  // Forward executor events
  executor.onEvent((event) => {
    emitEvent(event);
  });

  for (let i = 0; i < maxConcurrent; i++) {
    const worker = createWorker();
    workers.set(worker.id, worker);
  }

  startHealthCheck();

  return {
    async execute(code: string, config?: Partial<SandboxConfig>): Promise<SandboxResult> {
      const request: ExecutionRequest = {
        id: randomUUID(),
        type: "code",
        content: code,
        config: { ...DEFAULT_SANDBOX_CONFIG, ...config },
      };

      return enqueue(request);
    },

    async executeFile(
      path: string,
      args?: string[],
      config?: Partial<SandboxConfig>
    ): Promise<SandboxResult> {
      const request: ExecutionRequest = {
        id: randomUUID(),
        type: "file",
        content: path,
        config: { ...DEFAULT_SANDBOX_CONFIG, ...config },
      };

      if (args) {
        request.args = args;
      }

      return enqueue(request);
    },

    async executeRequest(request: ExecutionRequest): Promise<SandboxResult> {
      return enqueue(request);
    },

    getStats(): PoolStats {
      const { activeWorkers, idleWorkers, wedgedWorkers } = getWorkerCounts();
      return {
        ...stats,
        activeWorkers,
        idleWorkers,
        wedgedWorkers,
        uptime: Date.now() - stats.uptime,
      };
    },

    async isAvailable(): Promise<boolean> {
      return executor.isAvailable();
    },

    onEvent(handler: PoolEventHandler): () => void {
      eventHandlers.add(handler);
      return () => eventHandlers.delete(handler);
    },

    async shutdown(): Promise<void> {
      isShuttingDown = true;

      if (healthCheckInterval) {
        clearInterval(healthCheckInterval);
        healthCheckInterval = null;
      }

      await emitEvent({
        type: "pool_shutdown",
        timestamp: Date.now(),
        data: { stats: this.getStats() },
      });

      // Reject all queued requests
      for (const queued of queue) {
        queued.reject(new Error("Pool is shutting down"));
      }
      queue.length = 0;

      // Wait for active executions to complete
      while (activeCount > 0) {
        await new Promise((resolve) => setTimeout(resolve, 100));
      }

      eventHandlers.clear();
      workers.clear();
    },
  };
}
