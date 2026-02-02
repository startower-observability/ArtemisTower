/**
 * @artemis/sandbox - Deno Executor
 *
 * Executes code in a Deno subprocess with permission controls.
 * Uses Bun's subprocess API to spawn isolated Deno processes.
 */

import { randomUUID } from "node:crypto";
import type {
  ExecutionRequest,
  PoolEvent,
  PoolEventHandler,
  SandboxConfig,
  SandboxResult,
} from "./types.js";
import { DEFAULT_SANDBOX_CONFIG } from "./types.js";

export interface DenoExecutor {
  /**
   * Execute code string in isolated Deno process
   */
  executeCode(code: string, config?: Partial<SandboxConfig>): Promise<SandboxResult>;

  /**
   * Execute a TypeScript/JavaScript file
   */
  executeFile(
    path: string,
    args?: string[],
    config?: Partial<SandboxConfig>
  ): Promise<SandboxResult>;

  /**
   * Execute a request
   */
  execute(request: ExecutionRequest): Promise<SandboxResult>;

  /**
   * Check if Deno is available
   */
  isAvailable(): Promise<boolean>;

  /**
   * Get Deno version
   */
  getVersion(): Promise<string | null>;

  /**
   * Subscribe to events
   */
  onEvent(handler: PoolEventHandler): () => void;

  /**
   * Terminate an active isolate
   */
  terminate(isolateId: string): boolean;
}

/**
 * Create a Deno executor instance
 */
export function createDenoExecutor(): DenoExecutor {
  const eventHandlers = new Set<PoolEventHandler>();
  const activeProcesses = new Map<string, Bun.Subprocess>();

  async function emitEvent(event: PoolEvent): Promise<void> {
    for (const handler of eventHandlers) {
      try {
        await handler(event);
      } catch {
        // Ignore handler errors
      }
    }
  }

  /**
   * Build Deno command line arguments from config
   */
  function buildDenoArgs(
    config: SandboxConfig,
    scriptPath: string,
    scriptArgs?: string[]
  ): string[] {
    const args: string[] = ["run"];

    // Add permission flags
    if (config.permissions.length === 0) {
      // No permissions - most restrictive
      // Deno runs with no permissions by default when no --allow-* flags
    } else {
      for (const perm of config.permissions) {
        switch (perm) {
          case "read":
            if (config.allowedPaths?.length) {
              args.push(`--allow-read=${config.allowedPaths.join(",")}`);
            } else {
              args.push("--allow-read");
            }
            break;
          case "write":
            if (config.allowedPaths?.length) {
              args.push(`--allow-write=${config.allowedPaths.join(",")}`);
            } else {
              args.push("--allow-write");
            }
            break;
          case "net":
            if (config.allowedHosts?.length) {
              args.push(`--allow-net=${config.allowedHosts.join(",")}`);
            } else {
              args.push("--allow-net");
            }
            break;
          case "env":
            args.push("--allow-env");
            break;
          case "run":
            args.push("--allow-run");
            break;
          case "ffi":
            args.push("--allow-ffi");
            break;
          case "hrtime":
            args.push("--allow-hrtime");
            break;
        }
      }
    }

    // Add deny flags
    if (config.denyPaths?.length) {
      args.push(`--deny-read=${config.denyPaths.join(",")}`);
      args.push(`--deny-write=${config.denyPaths.join(",")}`);
    }

    // Memory limit (v8 flags)
    const memoryMB = Math.floor(config.memoryLimit / (1024 * 1024));
    args.push(`--v8-flags=--max-old-space-size=${memoryMB}`);

    // Add the script path
    args.push(scriptPath);

    // Add script arguments if any
    if (scriptArgs?.length) {
      args.push("--", ...scriptArgs);
    }

    return args;
  }

  /**
   * Run Deno subprocess with timeout
   */
  async function runDeno(
    args: string[],
    config: SandboxConfig,
    isolateId: string
  ): Promise<SandboxResult> {
    const startTime = Date.now();
    let proc: Bun.Subprocess | null = null;

    await emitEvent({
      type: "execution_started",
      timestamp: startTime,
      isolateId,
      data: { args },
    });

    try {
      const spawnOptions: { cwd?: string; env: NodeJS.ProcessEnv; stdout: "pipe"; stderr: "pipe" } =
        {
          env: config.env ? { ...process.env, ...config.env } : process.env,
          stdout: "pipe",
          stderr: "pipe",
        };
      if (config.cwd) {
        spawnOptions.cwd = config.cwd;
      }
      proc = Bun.spawn(["deno", ...args], spawnOptions);
      activeProcesses.set(isolateId, proc);

      // Create timeout
      const timeoutPromise = new Promise<"timeout">((resolve) => {
        setTimeout(() => resolve("timeout"), config.timeout);
      });

      // Wait for process or timeout
      const exitPromise = proc.exited;
      const result = await Promise.race([exitPromise, timeoutPromise]);

      const durationMs = Date.now() - startTime;

      if (result === "timeout") {
        // Kill the process
        proc.kill();

        await emitEvent({
          type: "execution_timeout",
          timestamp: Date.now(),
          isolateId,
          data: { durationMs, timeout: config.timeout },
        });

        return {
          success: false,
          error: `Execution timed out after ${config.timeout}ms`,
          exitCode: -1,
          durationMs,
          memoryUsed: 0,
          isolateId,
        };
      }

      // Collect output
      const stdout = proc.stdout
        ? await new Response(proc.stdout as ReadableStream<Uint8Array>).text()
        : "";
      const stderr = proc.stderr
        ? await new Response(proc.stderr as ReadableStream<Uint8Array>).text()
        : "";
      const exitCode = await proc.exited;

      const sandboxResult: SandboxResult = {
        success: exitCode === 0,
        exitCode,
        durationMs,
        memoryUsed: 0, // Bun doesn't provide memory usage directly
        isolateId,
      };

      if (stdout) {
        sandboxResult.output = stdout;
      }
      if (stderr) {
        sandboxResult.error = stderr;
      }

      await emitEvent({
        type: exitCode === 0 ? "execution_completed" : "execution_failed",
        timestamp: Date.now(),
        isolateId,
        data: { exitCode, durationMs },
      });

      return sandboxResult;
    } catch (error) {
      const durationMs = Date.now() - startTime;

      await emitEvent({
        type: "execution_failed",
        timestamp: Date.now(),
        isolateId,
        data: { error: error instanceof Error ? error.message : "Unknown error" },
      });

      return {
        success: false,
        error: error instanceof Error ? error.message : "Execution failed",
        exitCode: -1,
        durationMs,
        memoryUsed: 0,
        isolateId,
      };
    } finally {
      if (proc) {
        activeProcesses.delete(isolateId);
      }
    }
  }

  return {
    async executeCode(code: string, config?: Partial<SandboxConfig>): Promise<SandboxResult> {
      const fullConfig = { ...DEFAULT_SANDBOX_CONFIG, ...config };
      const isolateId = fullConfig.isolateId ?? randomUUID();

      // Write code to temp file
      const tempFile = `/tmp/artemis-sandbox-${isolateId}.ts`;
      await Bun.write(tempFile, code);

      try {
        const args = buildDenoArgs(fullConfig, tempFile);
        return await runDeno(args, fullConfig, isolateId);
      } finally {
        // Clean up temp file
        try {
          const fs = await import("node:fs/promises");
          await fs.unlink(tempFile);
        } catch {
          // Ignore cleanup errors
        }
      }
    },

    async executeFile(
      path: string,
      args?: string[],
      config?: Partial<SandboxConfig>
    ): Promise<SandboxResult> {
      const fullConfig = { ...DEFAULT_SANDBOX_CONFIG, ...config };
      const isolateId = fullConfig.isolateId ?? randomUUID();

      const denoArgs = buildDenoArgs(fullConfig, path, args);
      return await runDeno(denoArgs, fullConfig, isolateId);
    },

    async execute(request: ExecutionRequest): Promise<SandboxResult> {
      const isolateId = request.config.isolateId ?? request.id;

      switch (request.type) {
        case "code":
          return this.executeCode(request.content, { ...request.config, isolateId });
        case "file":
          return this.executeFile(request.content, request.args?.map(String), {
            ...request.config,
            isolateId,
          });
        case "function": {
          // For function type, wrap in executable code
          const code = `
            const fn = ${request.content};
            const result = await fn(...${JSON.stringify(request.args ?? [])});
            console.log(JSON.stringify(result));
          `;
          return this.executeCode(code, { ...request.config, isolateId });
        }
        default:
          return {
            success: false,
            error: `Unknown execution type: ${request.type}`,
            exitCode: -1,
            durationMs: 0,
            memoryUsed: 0,
            isolateId,
          };
      }
    },

    async isAvailable(): Promise<boolean> {
      try {
        const proc = Bun.spawn(["deno", "--version"], {
          stdout: "pipe",
          stderr: "pipe",
        });
        const exitCode = await proc.exited;
        return exitCode === 0;
      } catch {
        return false;
      }
    },

    async getVersion(): Promise<string | null> {
      try {
        const proc = Bun.spawn(["deno", "--version"], {
          stdout: "pipe",
          stderr: "pipe",
        });
        const output = await new Response(proc.stdout).text();
        const match = output.match(/deno (\d+\.\d+\.\d+)/);
        return match?.[1] ?? null;
      } catch {
        return null;
      }
    },

    onEvent(handler: PoolEventHandler): () => void {
      eventHandlers.add(handler);
      return () => eventHandlers.delete(handler);
    },

    terminate(isolateId: string): boolean {
      const proc = activeProcesses.get(isolateId);
      if (!proc) {
        return false;
      }
      try {
        proc.kill();
      } catch {
        // Ignore termination errors
      }
      activeProcesses.delete(isolateId);
      return true;
    },
  };
}
