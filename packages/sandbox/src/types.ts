/**
 * @artemis/sandbox - Types
 *
 * Type definitions for the sandbox execution environment.
 */

// Available permissions for sandbox
export type SandboxPermission =
  | "read" // File system read
  | "write" // File system write
  | "net" // Network access
  | "env" // Environment variables
  | "run" // Subprocess execution
  | "ffi" // Foreign function interface
  | "hrtime"; // High-resolution time

// Sandbox configuration
export interface SandboxConfig {
  // Execution limits
  timeout: number; // Maximum execution time in milliseconds
  memoryLimit: number; // Maximum memory in bytes

  // Permissions
  permissions: SandboxPermission[];
  allowedPaths?: string[]; // Paths allowed for read/write
  allowedHosts?: string[]; // Hosts allowed for network access
  denyPaths?: string[]; // Paths explicitly denied

  // Environment
  env?: Record<string, string>; // Environment variables to pass
  cwd?: string; // Working directory

  // Isolation
  isolateId?: string; // Unique ID for tracking
  poolId?: string; // Pool this belongs to
}

// Result of sandbox execution
export interface SandboxResult {
  success: boolean;
  output?: string;
  error?: string;
  exitCode: number;
  durationMs: number;
  memoryUsed: number;
  isolateId?: string;
}

// Execution request
export interface ExecutionRequest {
  id: string;
  type: "code" | "file" | "function";
  content: string; // Code, file path, or function name
  args?: unknown[]; // Arguments for function/file
  config: SandboxConfig;
}

// Pool statistics
export interface PoolStats {
  totalExecutions: number;
  successfulExecutions: number;
  failedExecutions: number;
  timedOutExecutions: number;
  averageDurationMs: number;
  activeIsolates: number;
  maxIsolates: number;
  uptime: number;
  activeWorkers: number;
  idleWorkers: number;
  wedgedWorkers: number;
  totalTasksCompleted: number;
  totalTasksFailed: number;
  avgTaskDurationMs: number;
}

export interface SandboxPoolConfig {
  healthCheckIntervalMs?: number;
  maxWorkerFailures?: number;
  enableHealthMonitoring?: boolean;
}

// Pool events
export type PoolEventType =
  | "isolate_created"
  | "isolate_destroyed"
  | "execution_started"
  | "execution_completed"
  | "execution_failed"
  | "execution_timeout"
  | "pool_shutdown";

export interface PoolEvent {
  type: PoolEventType;
  timestamp: number;
  isolateId?: string;
  requestId?: string;
  data?: Record<string, unknown>;
}

export type PoolEventHandler = (event: PoolEvent) => void | Promise<void>;

export interface PoolEvents {
  onWorkerWedged?: (workerId: string, elapsedMs: number) => void;
  onWorkerCrashed?: (workerId: string, exitCode: number) => void;
  onWorkerReplaced?: (oldId: string, newId: string) => void;
  onPoolDegraded?: (reason: string, activeWorkers: number) => void;
}

// Default configuration
export const DEFAULT_SANDBOX_CONFIG: SandboxConfig = {
  timeout: 30000, // 30 seconds
  memoryLimit: 256 * 1024 * 1024, // 256MB
  permissions: [], // No permissions by default (most restrictive)
};

// Restricted defaults for untrusted code
export const RESTRICTED_SANDBOX_CONFIG: SandboxConfig = {
  timeout: 5000, // 5 seconds
  memoryLimit: 64 * 1024 * 1024, // 64MB
  permissions: [], // No permissions
  denyPaths: ["/", "~", "%USERPROFILE%", "%APPDATA%"],
};

// Defaults for trusted internal tools
export const TRUSTED_SANDBOX_CONFIG: SandboxConfig = {
  timeout: 60000, // 60 seconds
  memoryLimit: 512 * 1024 * 1024, // 512MB
  permissions: ["read", "net", "env"],
  allowedHosts: ["api.openai.com", "api.anthropic.com", "generativelanguage.googleapis.com"],
};
