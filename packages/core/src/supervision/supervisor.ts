import { type Subprocess, env as bunEnv, spawn } from "bun";

export type ProcessState = "starting" | "running" | "stopping" | "stopped" | "crashed" | "down";
export type RestartStrategy = "one-for-one" | "one-for-all" | "rest-for-one";

export interface SupervisorConfig {
  maxRestarts: number;
  restartWindowMs: number;
  initialDelayMs: number;
  maxDelayMs: number;
  backoffMultiplier: number;
  healthCheckIntervalMs: number;
  healthCheckTimeoutMs: number;
  strategy: RestartStrategy;
}

export interface ChildSpec {
  id: string;
  command: string[];
  env?: Record<string, string>;
  cwd?: string;
  restart: "permanent" | "transient" | "temporary";
}

export interface SupervisorEvents {
  onStateChange?: (id: string, state: ProcessState) => void;
  onRestart?: (id: string, attempt: number, delay: number) => void;
  onCrashLoop?: (id: string, restarts: number) => void;
  onHealthCheckFail?: (id: string, elapsed: number) => void;
}

export interface Supervisor {
  start(spec: ChildSpec): Promise<void>;
  stop(id: string, timeout?: number): Promise<void>;
  stopAll(timeout?: number): Promise<void>;
  getState(id: string): ProcessState | undefined;
  getAllStates(): Map<string, ProcessState>;
  sendMessage(id: string, message: unknown): void;
}

interface ChildRuntime {
  spec: ChildSpec;
  process: Subprocess | null;
  state: ProcessState;
  restartTimestamps: number[];
  restartTimer: ReturnType<typeof setTimeout> | null;
  healthTimer: ReturnType<typeof setInterval> | null;
  lastHeartbeat: number;
  healthFailed: boolean;
  stopping: boolean;
  startIndex: number;
}

const DEFAULT_CONFIG: SupervisorConfig = {
  maxRestarts: 5,
  restartWindowMs: 60000,
  initialDelayMs: 1000,
  maxDelayMs: 30000,
  backoffMultiplier: 2,
  healthCheckIntervalMs: 10000,
  healthCheckTimeoutMs: 30000,
  strategy: "one-for-one",
};

export function createSupervisor(
  config: Partial<SupervisorConfig>,
  events: SupervisorEvents = {},
  deps: { spawn?: typeof spawn } = {}
): Supervisor {
  const spawnFn = deps.spawn ?? spawn;
  const settings: SupervisorConfig = { ...DEFAULT_CONFIG, ...config };
  const children = new Map<string, ChildRuntime>();
  let startCounter = 0;

  function setState(id: string, state: ProcessState): void {
    const child = children.get(id);
    if (!child || child.state === state) return;
    child.state = state;
    events.onStateChange?.(id, state);
  }

  function isHeartbeat(message: unknown): boolean {
    if (message === "heartbeat") return true;
    if (!message || typeof message !== "object") return false;
    const candidate = message as Record<string, unknown>;
    return (
      candidate.type === "heartbeat" ||
      candidate.event === "heartbeat" ||
      candidate.heartbeat === true
    );
  }

  function clearHealthTimer(child: ChildRuntime): void {
    if (child.healthTimer) {
      clearInterval(child.healthTimer);
      child.healthTimer = null;
    }
  }

  function clearRestartTimer(child: ChildRuntime): void {
    if (child.restartTimer) {
      clearTimeout(child.restartTimer);
      child.restartTimer = null;
    }
  }

  function shouldRestart(child: ChildRuntime, exitCode: number | null): boolean {
    if (child.spec.restart === "temporary") return false;
    if (child.spec.restart === "transient") return exitCode !== 0;
    return true;
  }

  function pruneRestarts(child: ChildRuntime, now: number): void {
    child.restartTimestamps = child.restartTimestamps.filter(
      (timestamp) => now - timestamp <= settings.restartWindowMs
    );
  }

  function scheduleRestart(child: ChildRuntime): void {
    const now = Date.now();
    pruneRestarts(child, now);

    const previous = child.restartTimestamps.length;
    const attempt = previous + 1;
    if (attempt > settings.maxRestarts) {
      clearRestartTimer(child);
      setState(child.spec.id, "down");
      events.onCrashLoop?.(child.spec.id, attempt);
      return;
    }

    const delay = Math.min(
      settings.initialDelayMs * settings.backoffMultiplier ** previous,
      settings.maxDelayMs
    );

    child.restartTimestamps.push(now);
    clearRestartTimer(child);
    events.onRestart?.(child.spec.id, attempt, delay);

    child.restartTimer = setTimeout(() => {
      child.restartTimer = null;
      if (child.state === "down" || child.stopping) return;
      void spawnChild(child);
    }, delay);
  }

  function startHealthMonitor(child: ChildRuntime): void {
    clearHealthTimer(child);
    child.healthFailed = false;
    child.healthTimer = setInterval(() => {
      if (child.state !== "running" || !child.process || child.stopping) return;
      const elapsed = Date.now() - child.lastHeartbeat;
      if (elapsed <= settings.healthCheckTimeoutMs) return;
      if (child.healthFailed) return;
      child.healthFailed = true;
      events.onHealthCheckFail?.(child.spec.id, elapsed);
      setState(child.spec.id, "crashed");
      try {
        child.process.kill("SIGTERM");
      } catch {
        // Ignore kill errors
      }
      setTimeout(() => {
        if (child.process && child.process.exitCode === null) {
          try {
            child.process.kill("SIGKILL");
          } catch {
            // Ignore kill errors
          }
        }
      }, settings.healthCheckTimeoutMs);
    }, settings.healthCheckIntervalMs);
  }

  function handleIpcMessage(id: string, message: unknown): void {
    if (!isHeartbeat(message)) return;
    const child = children.get(id);
    if (!child) return;
    child.lastHeartbeat = Date.now();
  }

  async function spawnChild(child: ChildRuntime): Promise<void> {
    if (child.state === "down") return;
    setState(child.spec.id, "starting");
    child.stopping = false;
    child.lastHeartbeat = Date.now();
    child.healthFailed = false;

    const env = child.spec.env ? { ...bunEnv, ...child.spec.env } : { ...bunEnv };
    child.process = spawnFn(child.spec.command, {
      env,
      cwd: child.spec.cwd ?? process.cwd(),
      ipc: (message) => handleIpcMessage(child.spec.id, message),
    });

    startHealthMonitor(child);
    setState(child.spec.id, "running");

    child.process.exited
      .then((exitCode) => {
        handleExit(child.spec.id, exitCode);
      })
      .catch(() => {
        handleExit(child.spec.id, null);
      });
  }

  function handleExit(id: string, exitCode: number | null): void {
    const child = children.get(id);
    if (!child) return;
    clearHealthTimer(child);
    child.process = null;

    if (child.stopping) {
      setState(id, "stopped");
      return;
    }

    const restartAllowed = shouldRestart(child, exitCode);
    setState(id, restartAllowed ? "crashed" : "stopped");
    if (!restartAllowed) return;

    const affected = getRestartTargets(id);
    for (const targetId of affected) {
      const target = children.get(targetId);
      if (!target) continue;
      if (target.state === "down") continue;
      if (target.spec.restart === "temporary") continue;
      if (targetId !== id && target.process) {
        try {
          target.process.kill("SIGTERM");
        } catch {
          // Ignore kill errors
        }
      }
      scheduleRestart(target);
    }
  }

  function getRestartTargets(failedId: string): string[] {
    const failed = children.get(failedId);
    if (!failed) return [failedId];
    if (settings.strategy === "one-for-one") return [failedId];

    const ordered = Array.from(children.values())
      .sort((a, b) => a.startIndex - b.startIndex)
      .map((child) => child.spec.id);

    if (settings.strategy === "one-for-all") return ordered;
    const index = ordered.indexOf(failedId);
    if (index === -1) return [failedId];
    return ordered.slice(index);
  }

  async function terminateChild(child: ChildRuntime, timeout = 5000): Promise<void> {
    clearRestartTimer(child);
    clearHealthTimer(child);
    child.stopping = true;

    if (!child.process) {
      setState(child.spec.id, "stopped");
      return;
    }

    setState(child.spec.id, "stopping");
    try {
      child.process.kill("SIGTERM");
    } catch {
      // Ignore kill errors
    }

    const timeoutPromise = new Promise<"timeout">((resolve) => {
      setTimeout(() => resolve("timeout"), timeout);
    });

    const result = await Promise.race([child.process.exited, timeoutPromise]);
    if (result === "timeout" && child.process.exitCode === null) {
      try {
        child.process.kill("SIGKILL");
      } catch {
        // Ignore kill errors
      }
      try {
        await child.process.exited;
      } catch {
        // Ignore exit errors
      }
    }

    child.process = null;
    setState(child.spec.id, "stopped");
  }

  return {
    async start(spec: ChildSpec): Promise<void> {
      if (children.has(spec.id)) {
        throw new Error(`Supervisor already has child '${spec.id}'`);
      }

      const child: ChildRuntime = {
        spec,
        process: null,
        state: "stopped",
        restartTimestamps: [],
        restartTimer: null,
        healthTimer: null,
        lastHeartbeat: Date.now(),
        healthFailed: false,
        stopping: false,
        startIndex: startCounter++,
      };

      children.set(spec.id, child);
      await spawnChild(child);
    },

    async stop(id: string, timeout?: number): Promise<void> {
      const child = children.get(id);
      if (!child) return;
      await terminateChild(child, timeout);
    },

    async stopAll(timeout?: number): Promise<void> {
      const tasks = Array.from(children.values()).map((child) => terminateChild(child, timeout));
      await Promise.all(tasks);
    },

    getState(id: string): ProcessState | undefined {
      return children.get(id)?.state;
    },

    getAllStates(): Map<string, ProcessState> {
      return new Map(Array.from(children.entries()).map(([id, child]) => [id, child.state]));
    },

    sendMessage(id: string, message: unknown): void {
      const child = children.get(id);
      if (!child?.process) return;
      try {
        child.process.send(message);
      } catch {
        // Ignore send errors
      }
    },
  };
}
