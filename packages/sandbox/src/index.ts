/**
 * @artemis/sandbox
 *
 * Deno Isolate Pool for secure tool execution.
 * All code runs in isolated sandboxes with restricted permissions.
 *
 * Security Features:
 * - Permission-based access control (read, write, net, env, run, ffi)
 * - Execution timeout enforcement
 * - Memory limits via V8 flags
 * - Path whitelisting/blacklisting
 * - Network host restrictions
 *
 * Usage:
 * ```typescript
 * import { createSandboxPool, RESTRICTED_SANDBOX_CONFIG } from "@artemis/sandbox";
 *
 * const pool = createSandboxPool(4); // 4 concurrent executors
 *
 * // Execute untrusted code with strict restrictions
 * const result = await pool.execute(`
 *   console.log("Hello from sandbox!");
 * `, RESTRICTED_SANDBOX_CONFIG);
 *
 * // Execute trusted tool with more permissions
 * const result = await pool.execute(`
 *   const resp = await fetch("https://api.example.com/data");
 *   console.log(await resp.json());
 * `, {
 *   permissions: ["net"],
 *   allowedHosts: ["api.example.com"],
 *   timeout: 10000,
 * });
 * ```
 */

export const VERSION = "0.1.0";

// Types
export type {
  SandboxPermission,
  SandboxConfig,
  SandboxResult,
  ExecutionRequest,
  SandboxPoolConfig,
  PoolStats,
  PoolEvent,
  PoolEventType,
  PoolEventHandler,
  PoolEvents,
} from "./types.js";

export {
  DEFAULT_SANDBOX_CONFIG,
  RESTRICTED_SANDBOX_CONFIG,
  TRUSTED_SANDBOX_CONFIG,
} from "./types.js";

// Executor
export type { DenoExecutor } from "./executor.js";
export { createDenoExecutor } from "./executor.js";

// Pool
export type { SandboxPool } from "./pool.js";
export { createSandboxPool } from "./pool.js";
