/**
 * Agent Pool
 *
 * Manages a pool of agents for parallel task execution.
 * Handles task queueing, agent allocation, and result aggregation.
 */

import type { ToolRegistry } from "../tools/index.js";
import type { LLMProviderConfig } from "../types.js";
import type { AgentTeam, RoleAgent } from "./roles.js";
import { createAgentTeam } from "./roles.js";
import {
  type AgentPoolStats,
  type AgentRole,
  type DelegatedTask,
  type MultiAgentEvent,
  type MultiAgentEventHandler,
  type TaskResult,
  type TaskStatus,
  getRoleForTaskType,
} from "./types.js";

// =============================================================================
// Agent Pool Configuration
// =============================================================================

/**
 * Configuration for the agent pool
 */
export interface AgentPoolConfig {
  /** LLM configuration */
  llm: LLMProviderConfig;
  /** Session ID */
  sessionId: string;
  /** Tool registry */
  toolRegistry?: ToolRegistry;
  /** Number of agents per role */
  agentsPerRole?: Partial<Record<AgentRole, number>>;
  /** Maximum concurrent tasks */
  maxConcurrentTasks: number;
  /** Default task timeout in ms */
  defaultTimeoutMs: number;
  /** Event handler */
  onEvent?: MultiAgentEventHandler;
}

/**
 * Default pool configuration
 */
export const DEFAULT_POOL_CONFIG: Omit<AgentPoolConfig, "llm" | "sessionId"> = {
  maxConcurrentTasks: 10,
  defaultTimeoutMs: 120000,
  agentsPerRole: {
    main: 1,
    coder: 2,
    researcher: 2,
    analyst: 1,
    writer: 1,
  },
};

// =============================================================================
// Agent Pool Interface
// =============================================================================

/**
 * Agent pool for managing parallel agent execution
 */
export interface AgentPool {
  /** Submit a task to the pool */
  submit(task: DelegatedTask): Promise<TaskResult>;

  /** Submit multiple tasks in parallel */
  submitBatch(tasks: DelegatedTask[]): Promise<TaskResult[]>;

  /** Submit tasks with dependencies (respects order) */
  submitPipeline(tasks: DelegatedTask[]): Promise<TaskResult[]>;

  /** Cancel a running task */
  cancel(taskId: string): boolean;

  /** Cancel all running tasks */
  cancelAll(): void;

  /** Get task status */
  getTaskStatus(taskId: string): TaskStatus | null;

  /** Get pool statistics */
  getStats(): AgentPoolStats;

  /** Get the underlying agent team */
  getTeam(): AgentTeam;

  /** Shutdown the pool */
  shutdown(): Promise<void>;
}

// =============================================================================
// Internal Types
// =============================================================================

interface QueuedTask {
  task: DelegatedTask;
  resolve: (result: TaskResult) => void;
  reject: (error: Error) => void;
  abortController: AbortController;
}

// =============================================================================
// Agent Pool Implementation
// =============================================================================

/**
 * Create an agent pool
 */
export function createAgentPool(config: AgentPoolConfig): AgentPool {
  const poolConfig = { ...DEFAULT_POOL_CONFIG, ...config };

  // Create agent team
  const teamConfig: Parameters<typeof createAgentTeam>[0] = {
    llm: poolConfig.llm,
    sessionId: poolConfig.sessionId,
  };
  if (poolConfig.agentsPerRole) {
    teamConfig.agentsPerRole = poolConfig.agentsPerRole;
  }
  if (poolConfig.toolRegistry) {
    teamConfig.toolRegistry = poolConfig.toolRegistry;
  }
  const team = createAgentTeam(teamConfig);

  // Task management
  const taskQueue: QueuedTask[] = [];
  const runningTasks = new Map<string, QueuedTask>();
  const completedTasks = new Map<string, TaskResult>();
  let isShuttingDown = false;

  // Event handling
  const emitEvent = async (event: MultiAgentEvent): Promise<void> => {
    if (poolConfig.onEvent) {
      try {
        await poolConfig.onEvent(event);
      } catch (error) {
        console.error("Event handler error:", error);
      }
    }
  };

  // Process the task queue
  const processQueue = async (): Promise<void> => {
    if (isShuttingDown) return;

    while (taskQueue.length > 0 && runningTasks.size < poolConfig.maxConcurrentTasks) {
      const queuedTask = taskQueue.shift();
      if (!queuedTask) break;

      const { task } = queuedTask;

      // Check if dependencies are met
      if (task.dependsOn.length > 0) {
        const allDependenciesMet = task.dependsOn.every((depId) => {
          const depResult = completedTasks.get(depId);
          return depResult?.success === true;
        });

        if (!allDependenciesMet) {
          // Check if any dependency failed
          const anyDependencyFailed = task.dependsOn.some((depId) => {
            const depResult = completedTasks.get(depId);
            return depResult && !depResult.success;
          });

          if (anyDependencyFailed) {
            // Fail this task due to dependency failure
            const result: TaskResult = {
              success: false,
              output: null,
              error: "Dependency task failed",
              tokenUsage: { promptTokens: 0, completionTokens: 0, totalTokens: 0 },
              durationMs: 0,
              agentId: "",
              artifacts: [],
            };
            queuedTask.resolve(result);
            continue;
          }

          // Re-queue and wait for dependencies
          taskQueue.push(queuedTask);
          continue;
        }
      }

      // Find an available agent for the task
      const role = task.assignedRole ?? getRoleForTaskType(task.type);
      const agent = team.getAvailableAgent(role);

      if (!agent) {
        // No available agent, re-queue the task
        taskQueue.push(queuedTask);
        // Wait a bit before retrying
        await new Promise((resolve) => setTimeout(resolve, 100));
        continue;
      }

      // Start the task
      runningTasks.set(task.id, queuedTask);
      task.status = "running";
      task.startedAt = Date.now();
      task.assignedAgentId = agent.id;

      agent.markBusy(task.id);
      await emitEvent({ type: "task_started", taskId: task.id, agentId: agent.id });

      // Execute task in background
      executeTask(queuedTask, agent).catch((error) => {
        console.error(`Task ${task.id} execution error:`, error);
      });
    }
  };

  // Execute a single task
  const executeTask = async (queuedTask: QueuedTask, agent: RoleAgent): Promise<void> => {
    const { task, resolve, abortController } = queuedTask;
    const startTime = Date.now();

    try {
      // Set up timeout
      const timeoutId = setTimeout(() => {
        abortController.abort();
      }, task.timeoutMs);

      // Run the agent
      const result = await agent.agent.run({
        message: task.instructions,
        signal: abortController.signal,
        onEvent: async (event) => {
          if (event.type === "turn_end") {
            const progress = 50; // Simplified progress
            await emitEvent({
              type: "task_progress",
              taskId: task.id,
              progress,
              message: "Processing...",
            });
          }
        },
      });

      clearTimeout(timeoutId);

      // Create task result
      const taskResult: TaskResult = {
        success: result.success,
        output: result.response,
        error: result.error,
        tokenUsage: result.tokenUsage,
        durationMs: Date.now() - startTime,
        agentId: agent.id,
        artifacts: extractArtifacts(result.response),
      };

      // Update task status
      task.status = result.success ? "completed" : "failed";
      task.completedAt = Date.now();
      task.result = taskResult;

      // Update agent stats
      if (result.success) {
        agent.recordCompletion(taskResult.durationMs);
      } else {
        agent.recordFailure();
      }

      // Store completed result
      completedTasks.set(task.id, taskResult);
      runningTasks.delete(task.id);

      // Emit completion event
      await emitEvent({ type: "task_completed", taskId: task.id, result: taskResult });

      resolve(taskResult);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      const isAborted = abortController.signal.aborted;

      // Handle retry logic
      if (!isAborted && task.retryCount < task.maxRetries) {
        task.retryCount++;
        task.status = "retrying";
        agent.recordFailure();
        runningTasks.delete(task.id);

        await emitEvent({
          type: "task_failed",
          taskId: task.id,
          error: errorMessage,
          willRetry: true,
        });

        // Re-queue the task
        taskQueue.push(queuedTask);
        processQueue();
        return;
      }

      // Final failure
      const taskResult: TaskResult = {
        success: false,
        output: null,
        error: isAborted ? "Task timed out or was cancelled" : errorMessage,
        tokenUsage: { promptTokens: 0, completionTokens: 0, totalTokens: 0 },
        durationMs: Date.now() - startTime,
        agentId: agent.id,
        artifacts: [],
      };

      task.status = isAborted ? "cancelled" : "failed";
      task.completedAt = Date.now();
      task.result = taskResult;

      agent.recordFailure();
      completedTasks.set(task.id, taskResult);
      runningTasks.delete(task.id);

      await emitEvent({
        type: "task_failed",
        taskId: task.id,
        error: errorMessage,
        willRetry: false,
      });

      resolve(taskResult);
    }

    // Process next tasks in queue
    processQueue();
  };

  return {
    async submit(task: DelegatedTask): Promise<TaskResult> {
      if (isShuttingDown) {
        return {
          success: false,
          output: null,
          error: "Pool is shutting down",
          tokenUsage: { promptTokens: 0, completionTokens: 0, totalTokens: 0 },
          durationMs: 0,
          agentId: "",
          artifacts: [],
        };
      }

      await emitEvent({ type: "task_created", task });

      return new Promise<TaskResult>((resolve, reject) => {
        const queuedTask: QueuedTask = {
          task,
          resolve,
          reject,
          abortController: new AbortController(),
        };

        task.status = "queued";
        taskQueue.push(queuedTask);

        // Start processing
        processQueue();
      });
    },

    async submitBatch(tasks: DelegatedTask[]): Promise<TaskResult[]> {
      // Submit all tasks and wait for all to complete
      const promises = tasks.map((task) => this.submit(task));
      return Promise.all(promises);
    },

    async submitPipeline(tasks: DelegatedTask[]): Promise<TaskResult[]> {
      // Execute tasks respecting dependencies
      // Sort by dependencies first
      const sorted = topologicalSort(tasks);
      const results: TaskResult[] = [];

      for (const task of sorted) {
        const result = await this.submit(task);
        results.push(result);

        // Stop pipeline if a task fails and it's blocking
        if (!result.success && task.metadata.blocking) {
          break;
        }
      }

      return results;
    },

    cancel(taskId: string): boolean {
      // Try to cancel from queue first
      const queueIndex = taskQueue.findIndex((qt) => qt.task.id === taskId);
      if (queueIndex >= 0) {
        const removed = taskQueue.splice(queueIndex, 1);
        const queuedTask = removed[0];
        if (queuedTask) {
          queuedTask.task.status = "cancelled";
          queuedTask.resolve({
            success: false,
            output: null,
            error: "Task cancelled",
            tokenUsage: { promptTokens: 0, completionTokens: 0, totalTokens: 0 },
            durationMs: 0,
            agentId: "",
            artifacts: [],
          });
        }
        return true;
      }

      // Try to cancel running task
      const runningTask = runningTasks.get(taskId);
      if (runningTask) {
        runningTask.abortController.abort();
        return true;
      }

      return false;
    },

    cancelAll(): void {
      // Cancel all queued tasks
      while (taskQueue.length > 0) {
        const queuedTask = taskQueue.shift();
        if (queuedTask) {
          queuedTask.task.status = "cancelled";
          queuedTask.resolve({
            success: false,
            output: null,
            error: "Task cancelled",
            tokenUsage: { promptTokens: 0, completionTokens: 0, totalTokens: 0 },
            durationMs: 0,
            agentId: "",
            artifacts: [],
          });
        }
      }

      // Cancel all running tasks
      for (const [, queuedTask] of runningTasks) {
        queuedTask.abortController.abort();
      }
    },

    getTaskStatus(taskId: string): TaskStatus | null {
      // Check completed tasks
      const completed = completedTasks.get(taskId);
      if (completed) {
        return completed.success ? "completed" : "failed";
      }

      // Check running tasks
      if (runningTasks.has(taskId)) {
        return "running";
      }

      // Check queue
      const queued = taskQueue.find((qt) => qt.task.id === taskId);
      if (queued) {
        return queued.task.status;
      }

      return null;
    },

    getStats(): AgentPoolStats {
      const teamStats = team.getStats();

      return {
        totalAgents: teamStats.totalAgents,
        agentsByRole: {
          main: teamStats.byRole.main.total,
          coder: teamStats.byRole.coder.total,
          researcher: teamStats.byRole.researcher.total,
          analyst: teamStats.byRole.analyst.total,
          writer: teamStats.byRole.writer.total,
        },
        busyByRole: {
          main: teamStats.byRole.main.busy,
          coder: teamStats.byRole.coder.busy,
          researcher: teamStats.byRole.researcher.busy,
          analyst: teamStats.byRole.analyst.busy,
          writer: teamStats.byRole.writer.busy,
        },
        availableByRole: {
          main: teamStats.byRole.main.available,
          coder: teamStats.byRole.coder.available,
          researcher: teamStats.byRole.researcher.available,
          analyst: teamStats.byRole.analyst.available,
          writer: teamStats.byRole.writer.available,
        },
        totalTasksCompleted: teamStats.totalTasksCompleted,
        totalTasksFailed: teamStats.totalTasksFailed,
        avgTaskDurationMs: calculateAvgDuration(team.getAllAgents()),
        runningTasks: runningTasks.size,
        queuedTasks: taskQueue.length,
      };
    },

    getTeam(): AgentTeam {
      return team;
    },

    async shutdown(): Promise<void> {
      isShuttingDown = true;
      this.cancelAll();

      // Wait for running tasks to complete or cancel
      const maxWait = 5000;
      const start = Date.now();

      while (runningTasks.size > 0 && Date.now() - start < maxWait) {
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
    },
  };
}

// =============================================================================
// Helper Functions
// =============================================================================

/**
 * Extract artifacts from agent response
 */
function extractArtifacts(response: string): TaskResult["artifacts"] {
  const artifacts: TaskResult["artifacts"] = [];

  // Extract code blocks
  const codeBlockRegex = /```(\w+)?\n([\s\S]*?)```/g;
  let match = codeBlockRegex.exec(response);

  while (match !== null) {
    const language = match[1] ?? "text";
    const content = match[2] ?? "";

    artifacts.push({
      type: "code",
      name: `code-block-${artifacts.length + 1}.${getExtension(language)}`,
      content,
      mimeType: getMimeType(language),
    });

    match = codeBlockRegex.exec(response);
  }

  return artifacts;
}

/**
 * Get file extension for a language
 */
function getExtension(language: string): string {
  const extensions: Record<string, string> = {
    javascript: "js",
    typescript: "ts",
    python: "py",
    java: "java",
    rust: "rs",
    go: "go",
    ruby: "rb",
    php: "php",
    html: "html",
    css: "css",
    json: "json",
    yaml: "yaml",
    yml: "yml",
    markdown: "md",
    sql: "sql",
    shell: "sh",
    bash: "sh",
  };
  return extensions[language.toLowerCase()] ?? "txt";
}

/**
 * Get MIME type for a language
 */
function getMimeType(language: string): string {
  const mimeTypes: Record<string, string> = {
    javascript: "application/javascript",
    typescript: "application/typescript",
    python: "text/x-python",
    java: "text/x-java",
    json: "application/json",
    html: "text/html",
    css: "text/css",
    markdown: "text/markdown",
  };
  return mimeTypes[language.toLowerCase()] ?? "text/plain";
}

/**
 * Topological sort for task dependencies
 */
function topologicalSort(tasks: DelegatedTask[]): DelegatedTask[] {
  const sorted: DelegatedTask[] = [];
  const visited = new Set<string>();
  const visiting = new Set<string>();

  const taskMap = new Map(tasks.map((t) => [t.id, t]));

  function visit(task: DelegatedTask): void {
    if (visited.has(task.id)) return;
    if (visiting.has(task.id)) {
      throw new Error(`Circular dependency detected involving task ${task.id}`);
    }

    visiting.add(task.id);

    for (const depId of task.dependsOn) {
      const dep = taskMap.get(depId);
      if (dep) visit(dep);
    }

    visiting.delete(task.id);
    visited.add(task.id);
    sorted.push(task);
  }

  for (const task of tasks) {
    visit(task);
  }

  return sorted;
}

/**
 * Calculate average task duration across all agents
 */
function calculateAvgDuration(agents: RoleAgent[]): number {
  let totalDuration = 0;
  let totalTasks = 0;

  for (const agent of agents) {
    totalDuration += agent.stats.totalDurationMs;
    totalTasks += agent.stats.tasksCompleted;
  }

  return totalTasks > 0 ? totalDuration / totalTasks : 0;
}
