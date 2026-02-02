import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSupervisor } from "../supervisor";

const spawnMock = vi.fn();

describe("Process Supervisor", () => {
  let supervisor: ReturnType<typeof createSupervisor>;
  let lastProcess: any = null;

  beforeEach(() => {
    vi.useFakeTimers();

    spawnMock.mockImplementation((_command: string[], options: any) => {
      let resolveExited: any;
      const exited = new Promise((resolve) => {
        resolveExited = resolve;
      });
      const processMock = {
        pid: Math.floor(Math.random() * 10000),
        exited,
        resolveExited,
        kill: vi.fn((signal: string) => {
          if (processMock.exitCode === null) {
            processMock.exitCode = signal === "SIGKILL" ? 1 : 0;
            resolveExited(processMock.exitCode);
          }
        }),
        send: vi.fn(),
        exitCode: null as number | null,
        ipc: options.ipc,
      };
      lastProcess = processMock;
      return processMock;
    });
  });

  afterEach(async () => {
    if (supervisor) {
      await supervisor.stopAll();
    }
    vi.useRealTimers();
    vi.clearAllMocks();
    lastProcess = null;
  });

  describe("start/stop", () => {
    it("should start a child process", async () => {
      supervisor = createSupervisor({}, {}, { spawn: spawnMock });
      await supervisor.start({
        id: "test-child",
        command: ["echo", "hello"],
        restart: "permanent",
      });
      expect(supervisor.getState("test-child")).toBe("running");
      expect(spawnMock).toHaveBeenCalledWith(["echo", "hello"], expect.any(Object));
    });

    it("should stop a running process", async () => {
      supervisor = createSupervisor({}, {}, { spawn: spawnMock });
      await supervisor.start({ id: "test", command: ["sleep", "10"], restart: "permanent" });
      const currentProcess = lastProcess;

      const stopPromise = supervisor.stop("test");

      // Simulate exit after kill
      currentProcess.resolveExited(0);

      await stopPromise;
      expect(supervisor.getState("test")).toBe("stopped");
      expect(currentProcess.kill).toHaveBeenCalledWith("SIGTERM");
    });
  });

  describe("restart policy", () => {
    it("should restart permanent processes on exit", async () => {
      const onRestart = vi.fn();
      supervisor = createSupervisor({}, { onRestart }, { spawn: spawnMock });

      await supervisor.start({
        id: "perm",
        command: ["node", "app.js"],
        restart: "permanent",
      });

      const firstProcess = lastProcess;
      firstProcess.resolveExited(1);

      // Wait for promise microtasks
      await Promise.resolve();

      // Fast forward time for restart delay (default 1000ms)
      vi.advanceTimersByTime(1000);

      expect(onRestart).toHaveBeenCalledWith("perm", 1, 1000);
      expect(spawnMock).toHaveBeenCalledTimes(2);
      expect(supervisor.getState("perm")).toBe("running");
    });

    it("should NOT restart transient processes on clean exit", async () => {
      const onRestart = vi.fn();
      supervisor = createSupervisor({}, { onRestart }, { spawn: spawnMock });

      await supervisor.start({
        id: "trans",
        command: ["node", "task.js"],
        restart: "transient",
      });

      lastProcess.resolveExited(0);
      await Promise.resolve();
      vi.advanceTimersByTime(1000);

      expect(onRestart).not.toHaveBeenCalled();
      expect(spawnMock).toHaveBeenCalledTimes(1);
      expect(supervisor.getState("trans")).toBe("stopped");
    });

    it("should restart transient processes on crash", async () => {
      const onRestart = vi.fn();
      supervisor = createSupervisor({}, { onRestart }, { spawn: spawnMock });

      await supervisor.start({
        id: "trans-crash",
        command: ["node", "task.js"],
        restart: "transient",
      });

      lastProcess.resolveExited(1);
      await Promise.resolve();
      vi.advanceTimersByTime(1000);

      expect(onRestart).toHaveBeenCalled();
      expect(spawnMock).toHaveBeenCalledTimes(2);
      expect(supervisor.getState("trans-crash")).toBe("running");
    });

    it("should NOT restart temporary processes", async () => {
      const onRestart = vi.fn();
      supervisor = createSupervisor({}, { onRestart }, { spawn: spawnMock });

      await supervisor.start({
        id: "temp",
        command: ["node", "once.js"],
        restart: "temporary",
      });

      lastProcess.resolveExited(1);
      await Promise.resolve();
      vi.advanceTimersByTime(1000);

      expect(onRestart).not.toHaveBeenCalled();
      expect(spawnMock).toHaveBeenCalledTimes(1);
      expect(supervisor.getState("temp")).toBe("stopped");
    });
  });

  describe("exponential backoff", () => {
    it("should increase delay between restarts", async () => {
      const onRestart = vi.fn();
      supervisor = createSupervisor(
        {
          initialDelayMs: 100,
          backoffMultiplier: 2,
          maxDelayMs: 1000,
        },
        { onRestart },
        { spawn: spawnMock }
      );

      await supervisor.start({ id: "backoff", command: ["cmd"], restart: "permanent" });

      // Restart 1: 100ms
      lastProcess.resolveExited(1);
      await Promise.resolve();
      vi.advanceTimersByTime(100);
      expect(onRestart).toHaveBeenLastCalledWith("backoff", 1, 100);

      // Restart 2: 200ms
      lastProcess.resolveExited(1);
      await Promise.resolve();
      vi.advanceTimersByTime(200);
      expect(onRestart).toHaveBeenLastCalledWith("backoff", 2, 200);

      // Restart 3: 400ms
      lastProcess.resolveExited(1);
      await Promise.resolve();
      vi.advanceTimersByTime(400);
      expect(onRestart).toHaveBeenLastCalledWith("backoff", 3, 400);
    });

    it("should cap delay at maxDelayMs", async () => {
      const onRestart = vi.fn();
      supervisor = createSupervisor(
        {
          initialDelayMs: 100,
          backoffMultiplier: 10,
          maxDelayMs: 500,
        },
        { onRestart },
        { spawn: spawnMock }
      );

      await supervisor.start({ id: "cap", command: ["cmd"], restart: "permanent" });

      // Restart 1: 100ms
      lastProcess.resolveExited(1);
      await Promise.resolve();
      vi.advanceTimersByTime(100);

      // Restart 2: 1000ms -> capped at 500ms
      lastProcess.resolveExited(1);
      await Promise.resolve();
      vi.advanceTimersByTime(500);
      expect(onRestart).toHaveBeenLastCalledWith("cap", 2, 500);
    });
  });

  describe("crash loop protection", () => {
    it("should detect crash loop and stop restarting", async () => {
      const onCrashLoop = vi.fn();
      supervisor = createSupervisor(
        {
          maxRestarts: 3,
          restartWindowMs: 10000,
        },
        { onCrashLoop },
        { spawn: spawnMock }
      );

      await supervisor.start({ id: "loop", command: ["cmd"], restart: "permanent" });

      // Crash 1
      lastProcess.resolveExited(1);
      await Promise.resolve();
      vi.advanceTimersByTime(1000);

      // Crash 2
      lastProcess.resolveExited(1);
      await Promise.resolve();
      vi.advanceTimersByTime(2000);

      // Crash 3
      lastProcess.resolveExited(1);
      await Promise.resolve();
      vi.advanceTimersByTime(4000);

      // Crash 4 -> Should trigger crash loop
      lastProcess.resolveExited(1);
      await Promise.resolve();

      expect(onCrashLoop).toHaveBeenCalledWith("loop", 4);
      expect(supervisor.getState("loop")).toBe("down");
      expect(spawnMock).toHaveBeenCalledTimes(4); // original + 3 restarts
    });
  });

  describe("health checks", () => {
    it("should detect missed heartbeats", async () => {
      const onHealthCheckFail = vi.fn();
      supervisor = createSupervisor(
        {
          healthCheckIntervalMs: 100,
          healthCheckTimeoutMs: 200,
        },
        { onHealthCheckFail },
        { spawn: spawnMock }
      );

      await supervisor.start({ id: "health", command: ["cmd"], restart: "permanent" });

      // First check (at 100ms): elapsed is 100ms <= 200ms timeout
      vi.advanceTimersByTime(100);
      expect(onHealthCheckFail).not.toHaveBeenCalled();

      // Second check (at 200ms): elapsed is 200ms <= 200ms timeout
      vi.advanceTimersByTime(100);
      expect(onHealthCheckFail).not.toHaveBeenCalled();

      // Third check (at 300ms): elapsed is 300ms > 200ms timeout
      vi.advanceTimersByTime(100);
      expect(onHealthCheckFail).toHaveBeenCalled();
      expect(supervisor.getState("health")).toBe("crashed");
      expect(lastProcess.kill).toHaveBeenCalledWith("SIGTERM");
    });

    it("should reset heartbeat timer on message", async () => {
      const onHealthCheckFail = vi.fn();
      supervisor = createSupervisor(
        {
          healthCheckIntervalMs: 100,
          healthCheckTimeoutMs: 200,
        },
        { onHealthCheckFail },
        { spawn: spawnMock }
      );

      await supervisor.start({ id: "health-ok", command: ["cmd"], restart: "permanent" });

      // Wait 150ms
      vi.advanceTimersByTime(150);

      // Send heartbeat
      lastProcess.ipc("heartbeat");

      // Wait another 150ms (total 300ms)
      vi.advanceTimersByTime(150);

      // Should NOT have failed because heartbeat reset the timer at 150ms
      // elapsed at 200ms check = 200 - 150 = 50ms
      // elapsed at 300ms check = 300 - 150 = 150ms
      expect(onHealthCheckFail).not.toHaveBeenCalled();

      // Wait another 100ms (total 400ms)
      vi.advanceTimersByTime(100);
      // elapsed at 400ms check = 400 - 150 = 250ms > 200ms
      expect(onHealthCheckFail).toHaveBeenCalled();
    });
  });
});
