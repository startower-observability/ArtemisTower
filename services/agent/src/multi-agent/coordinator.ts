/**
 * Agent Coordinator
 *
 * High-level orchestration layer that coordinates multi-agent workflows.
 * Handles complex task decomposition, result aggregation, and synthesis.
 */

import type { LLMMessage } from "@artemis/core";
import type { MemoryService } from "@artemis/memory";
import { type LLMProvider, createLLMProvider } from "../llm.js";
import type { ToolRegistry } from "../tools/index.js";
import type { LLMProviderConfig } from "../types.js";
import {
  type TaskDispatcher,
  createDefaultRoutingRules,
  createTaskDispatcher,
} from "./dispatcher.js";
import { type AgentPool, createAgentPool } from "./pool.js";
import {
  type AgentRole,
  type CoordinatorConfig,
  DEFAULT_COORDINATOR_CONFIG,
  type DelegatedTask,
  type MultiAgentEventHandler,
  type TaskResult,
  type TaskType,
  createDelegatedTask,
  inferTaskType,
} from "./types.js";

// =============================================================================
// Coordinator Configuration
// =============================================================================

/**
 * Full coordinator configuration
 */
export interface AgentCoordinatorConfig extends CoordinatorConfig {
  /** LLM configuration */
  llm: LLMProviderConfig;
  /** Session ID */
  sessionId: string;
  /** Tool registry */
  toolRegistry?: ToolRegistry;
  /** Memory service */
  memory?: MemoryService;
  /** Number of agents per role */
  agentsPerRole?: Partial<Record<AgentRole, number>>;
  /** Event handler */
  onEvent?: MultiAgentEventHandler;
}

// =============================================================================
// Coordinator Interface
// =============================================================================

/**
 * Agent coordinator for orchestrating multi-agent workflows
 */
export interface AgentCoordinator {
  /** Process a user request with multi-agent coordination */
  process(message: string, context?: LLMMessage[]): Promise<CoordinationResult>;

  /** Execute a pre-defined workflow */
  executeWorkflow(workflow: Workflow): Promise<CoordinationResult>;

  /** Get the underlying agent pool */
  getPool(): AgentPool;

  /** Get the task dispatcher */
  getDispatcher(): TaskDispatcher;

  /** Get coordination statistics */
  getStats(): CoordinatorStats;

  /** Shutdown the coordinator */
  shutdown(): Promise<void>;
}

/**
 * Result of coordinated execution
 */
export interface CoordinationResult {
  /** Final synthesized response */
  response: string;
  /** All tasks that were executed */
  tasks: DelegatedTask[];
  /** Results for each task */
  results: Map<string, TaskResult>;
  /** Total token usage */
  tokenUsage: {
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
  };
  /** Total duration in ms */
  durationMs: number;
  /** Whether all tasks succeeded */
  success: boolean;
  /** Errors if any */
  errors: string[];
}

/**
 * Pre-defined workflow
 */
export interface Workflow {
  /** Workflow ID */
  id: string;
  /** Workflow name */
  name: string;
  /** Workflow description */
  description: string;
  /** Steps in the workflow */
  steps: WorkflowStep[];
  /** Variables/context */
  variables: Record<string, unknown>;
}

/**
 * Step in a workflow
 */
export interface WorkflowStep {
  /** Step ID */
  id: string;
  /** Step name */
  name: string;
  /** Task type */
  type: TaskType;
  /** Target role */
  role?: AgentRole | undefined;
  /** Instructions template (can use {{variables}}) */
  instructions: string;
  /** Dependencies on other steps */
  dependsOn: string[];
  /** Whether to continue on failure */
  continueOnFailure: boolean;
  /** Extract variables from result */
  extractVariables?: Record<string, string> | undefined;
}

/**
 * Coordinator statistics
 */
export interface CoordinatorStats {
  totalRequests: number;
  totalTasks: number;
  successfulTasks: number;
  failedTasks: number;
  avgTasksPerRequest: number;
  avgDurationMs: number;
  poolStats: ReturnType<AgentPool["getStats"]>;
  dispatcherStats: ReturnType<TaskDispatcher["getStats"]>;
}

// =============================================================================
// Coordinator Implementation
// =============================================================================

/**
 * Create an agent coordinator
 */
export function createAgentCoordinator(config: AgentCoordinatorConfig): AgentCoordinator {
  const coordConfig = { ...DEFAULT_COORDINATOR_CONFIG, ...config };

  // Create LLM provider for decomposition/synthesis
  const llm = createLLMProvider(config.llm);

  // Create agent pool
  const poolConfig: Parameters<typeof createAgentPool>[0] = {
    llm: config.llm,
    sessionId: config.sessionId,
    maxConcurrentTasks: coordConfig.maxConcurrentTasks,
    defaultTimeoutMs: coordConfig.defaultTimeoutMs,
  };
  if (config.agentsPerRole) {
    poolConfig.agentsPerRole = config.agentsPerRole;
  }
  if (config.onEvent) {
    poolConfig.onEvent = config.onEvent;
  }
  if (config.toolRegistry) {
    poolConfig.toolRegistry = config.toolRegistry;
  }
  const pool = createAgentPool(poolConfig);

  // Create dispatcher with default rules
  const dispatcher = createTaskDispatcher(pool, {
    rules: createDefaultRoutingRules(),
    enableTaskSplitting: true,
  });

  // Statistics
  const stats = {
    totalRequests: 0,
    totalTasks: 0,
    successfulTasks: 0,
    failedTasks: 0,
    totalDurationMs: 0,
  };

  // Result cache (if enabled)
  const resultCache = new Map<string, { result: CoordinationResult; timestamp: number }>();

  return {
    async process(message: string, context?: LLMMessage[]): Promise<CoordinationResult> {
      const startTime = Date.now();
      stats.totalRequests++;

      // Check cache if enabled
      if (coordConfig.resultCaching) {
        const cacheKey = createCacheKey(message, context);
        const cached = resultCache.get(cacheKey);
        if (cached && Date.now() - cached.timestamp < coordConfig.cacheTtlMs) {
          return cached.result;
        }
      }

      try {
        // Step 1: Analyze and decompose the request
        const tasks = await decomposeRequest(llm, message, context);

        if (tasks.length === 0) {
          // Simple request, handle directly
          const directResult = await handleDirectRequest(llm, message, context);
          return directResult;
        }

        // Step 2: Dispatch tasks
        const results = new Map<string, TaskResult>();
        const errors: string[] = [];

        if (coordConfig.strategy === "parallel") {
          // Execute independent tasks in parallel
          const parallelTasks = tasks.filter((t) => t.dependsOn.length === 0);
          const serialTasks = tasks.filter((t) => t.dependsOn.length > 0);

          // Dispatch parallel tasks
          const parallelPromises = parallelTasks.map(async (task) => {
            dispatcher.dispatch(task);
            const result = await pool.submit(task);
            results.set(task.id, result);
            return { task, result };
          });

          await Promise.all(parallelPromises);

          // Dispatch serial tasks respecting dependencies
          for (const task of serialTasks) {
            // Wait for dependencies
            const depsMet = task.dependsOn.every((depId) => results.has(depId));
            if (!depsMet) {
              // Skip if dependencies failed
              const result: TaskResult = {
                success: false,
                output: null,
                error: "Dependencies not met",
                tokenUsage: { promptTokens: 0, completionTokens: 0, totalTokens: 0 },
                durationMs: 0,
                agentId: "",
                artifacts: [],
              };
              results.set(task.id, result);
              continue;
            }

            dispatcher.dispatch(task);
            const result = await pool.submit(task);
            results.set(task.id, result);
          }
        } else {
          // Sequential execution
          for (const task of tasks) {
            dispatcher.dispatch(task);
            const result = await pool.submit(task);
            results.set(task.id, result);

            if (!result.success) {
              errors.push(`Task ${task.id}: ${result.error}`);
            }
          }
        }

        // Step 3: Aggregate and synthesize results
        const aggregatedResult = await synthesizeResults(llm, message, tasks, results);

        // Update stats
        for (const [, result] of results) {
          stats.totalTasks++;
          if (result.success) {
            stats.successfulTasks++;
          } else {
            stats.failedTasks++;
          }
        }

        const coordinationResult: CoordinationResult = {
          response: aggregatedResult.response,
          tasks,
          results,
          tokenUsage: aggregatedResult.tokenUsage,
          durationMs: Date.now() - startTime,
          success: errors.length === 0,
          errors,
        };

        // Cache result
        if (coordConfig.resultCaching) {
          const cacheKey = createCacheKey(message, context);
          resultCache.set(cacheKey, {
            result: coordinationResult,
            timestamp: Date.now(),
          });
        }

        stats.totalDurationMs += coordinationResult.durationMs;

        return coordinationResult;
      } catch (error) {
        const errorMessage = error instanceof Error ? error.message : String(error);

        return {
          response: `Error processing request: ${errorMessage}`,
          tasks: [],
          results: new Map(),
          tokenUsage: { promptTokens: 0, completionTokens: 0, totalTokens: 0 },
          durationMs: Date.now() - startTime,
          success: false,
          errors: [errorMessage],
        };
      }
    },

    async executeWorkflow(workflow: Workflow): Promise<CoordinationResult> {
      const startTime = Date.now();
      stats.totalRequests++;

      const tasks: DelegatedTask[] = [];
      const results = new Map<string, TaskResult>();
      const errors: string[] = [];
      const variables = { ...workflow.variables };

      // Create tasks from workflow steps
      for (const step of workflow.steps) {
        const instructions = interpolateTemplate(step.instructions, variables);

        const task = createDelegatedTask(step.name, instructions, {
          type: step.type,
          assignedRole: step.role,
          dependsOn: step.dependsOn,
          metadata: {
            workflowId: workflow.id,
            stepId: step.id,
          },
        });

        tasks.push(task);
      }

      // Execute tasks
      for (const task of tasks) {
        const step = workflow.steps.find((s) => s.name === task.description);

        // Check dependencies
        const depsMet = task.dependsOn.every((depId) => {
          const depResult = results.get(depId);
          return depResult?.success === true;
        });

        if (!depsMet) {
          const failedDeps = task.dependsOn.filter((depId) => {
            const depResult = results.get(depId);
            return !depResult || !depResult.success;
          });

          if (step?.continueOnFailure) {
            const result: TaskResult = {
              success: false,
              output: null,
              error: `Skipped: dependencies failed [${failedDeps.join(", ")}]`,
              tokenUsage: { promptTokens: 0, completionTokens: 0, totalTokens: 0 },
              durationMs: 0,
              agentId: "",
              artifacts: [],
            };
            results.set(task.id, result);
            continue;
          }
          errors.push(`Workflow stopped: step "${task.description}" dependencies failed`);
          break;
        }

        // Execute task
        dispatcher.dispatch(task);
        const result = await pool.submit(task);
        results.set(task.id, result);

        // Extract variables if configured
        if (step?.extractVariables && result.success) {
          for (const [varName, path] of Object.entries(step.extractVariables)) {
            const value = extractValueFromPath(result.output, path);
            variables[varName] = value;
          }
        }

        if (!result.success) {
          errors.push(`Step "${task.description}": ${result.error}`);
          if (!step?.continueOnFailure) {
            break;
          }
        }

        // Update stats
        stats.totalTasks++;
        if (result.success) {
          stats.successfulTasks++;
        } else {
          stats.failedTasks++;
        }
      }

      // Synthesize final result
      const synthesized = await synthesizeResults(
        llm,
        `Workflow: ${workflow.name} - ${workflow.description}`,
        tasks,
        results
      );

      const coordinationResult: CoordinationResult = {
        response: synthesized.response,
        tasks,
        results,
        tokenUsage: synthesized.tokenUsage,
        durationMs: Date.now() - startTime,
        success: errors.length === 0,
        errors,
      };

      stats.totalDurationMs += coordinationResult.durationMs;

      return coordinationResult;
    },

    getPool(): AgentPool {
      return pool;
    },

    getDispatcher(): TaskDispatcher {
      return dispatcher;
    },

    getStats(): CoordinatorStats {
      return {
        totalRequests: stats.totalRequests,
        totalTasks: stats.totalTasks,
        successfulTasks: stats.successfulTasks,
        failedTasks: stats.failedTasks,
        avgTasksPerRequest: stats.totalRequests > 0 ? stats.totalTasks / stats.totalRequests : 0,
        avgDurationMs: stats.totalRequests > 0 ? stats.totalDurationMs / stats.totalRequests : 0,
        poolStats: pool.getStats(),
        dispatcherStats: dispatcher.getStats(),
      };
    },

    async shutdown(): Promise<void> {
      resultCache.clear();
      await pool.shutdown();
    },
  };
}

// =============================================================================
// Helper Functions
// =============================================================================

const DECOMPOSITION_PROMPT = `You are a task decomposition assistant. Analyze the user's request and break it down into discrete, actionable tasks.

For each task, identify:
1. The type of task (coding, research, analysis, writing, etc.)
2. Clear instructions
3. Dependencies on other tasks

Output as JSON array:
{
  "tasks": [
    {
      "type": "code_write|code_debug|research|analysis|documentation|generic",
      "description": "Brief task description",
      "instructions": "Detailed instructions",
      "dependsOn": []  // IDs of tasks this depends on
    }
  ],
  "needsDecomposition": true/false  // false if simple request that doesn't need multiple agents
}

If the request is simple and can be handled by a single agent, set needsDecomposition to false.`;

/**
 * Decompose a request into tasks
 */
async function decomposeRequest(
  llm: LLMProvider,
  message: string,
  context?: LLMMessage[]
): Promise<DelegatedTask[]> {
  const messages: Array<{ role: "user" | "assistant" | "system"; content: string }> = [
    { role: "system", content: DECOMPOSITION_PROMPT },
    { role: "user", content: message },
  ];

  // Add context if provided
  if (context?.length) {
    const contextStr = context
      .slice(-5)
      .map((m) => `${m.role}: ${m.content}`)
      .join("\n");
    messages[1] = {
      role: "user",
      content: `Previous context:\n${contextStr}\n\nCurrent request: ${message}`,
    };
  }

  const response = await llm.generate({ messages, tools: [] });

  // Parse response
  const jsonMatch = response.content.match(/\{[\s\S]*\}/);
  if (!jsonMatch) {
    return [];
  }

  try {
    const parsed = JSON.parse(jsonMatch[0]);

    if (!parsed.needsDecomposition || !Array.isArray(parsed.tasks)) {
      return [];
    }

    return parsed.tasks.map((t: Record<string, unknown>, idx: number) => {
      return createDelegatedTask(
        String(t.description ?? `Task ${idx + 1}`),
        String(t.instructions ?? String(t.description ?? "")),
        {
          type: inferTaskType(String(t.type ?? String(t.description ?? ""))),
          dependsOn: Array.isArray(t.dependsOn) ? t.dependsOn.map(String) : [],
        }
      );
    });
  } catch {
    return [];
  }
}

/**
 * Handle a simple direct request
 */
async function handleDirectRequest(
  llm: LLMProvider,
  message: string,
  context?: LLMMessage[]
): Promise<CoordinationResult> {
  const messages: Array<{ role: "user" | "assistant" | "system"; content: string }> = [
    { role: "system", content: "You are a helpful AI assistant." },
    { role: "user", content: message },
  ];

  if (context?.length) {
    for (const msg of context.slice(-10)) {
      messages.splice(-1, 0, {
        role: msg.role as "user" | "assistant" | "system",
        content: msg.content,
      });
    }
  }

  const response = await llm.generate({ messages, tools: [] });

  return {
    response: response.content,
    tasks: [],
    results: new Map(),
    tokenUsage: response.tokenUsage,
    durationMs: 0,
    success: true,
    errors: [],
  };
}

const SYNTHESIS_PROMPT = `You are a result synthesis assistant. Combine the results from multiple tasks into a coherent, comprehensive response.

Consider:
1. The original request
2. Results from each task
3. How they fit together
4. Any errors or gaps

Provide a clear, well-structured response that addresses the original request.`;

/**
 * Synthesize results from multiple tasks
 */
async function synthesizeResults(
  llm: LLMProvider,
  originalRequest: string,
  tasks: DelegatedTask[],
  results: Map<string, TaskResult>
): Promise<{
  response: string;
  tokenUsage: { promptTokens: number; completionTokens: number; totalTokens: number };
}> {
  // Build summary of task results
  const taskSummaries = tasks.map((task) => {
    const result = results.get(task.id);
    return {
      description: task.description,
      type: task.type,
      success: result?.success ?? false,
      output: result?.output ?? null,
      error: result?.error,
    };
  });

  const messages: Array<{ role: "user" | "assistant" | "system"; content: string }> = [
    { role: "system", content: SYNTHESIS_PROMPT },
    {
      role: "user",
      content: `Original request: ${originalRequest}

Task results:
${JSON.stringify(taskSummaries, null, 2)}

Please synthesize these results into a comprehensive response.`,
    },
  ];

  const response = await llm.generate({ messages, tools: [] });

  return {
    response: response.content,
    tokenUsage: response.tokenUsage,
  };
}

/**
 * Create cache key from message and context
 */
function createCacheKey(message: string, context?: LLMMessage[]): string {
  const contextHash = context
    ? context.map((m) => `${m.role}:${m.content.slice(0, 50)}`).join("|")
    : "";
  return `${message.slice(0, 100)}|${contextHash}`;
}

/**
 * Interpolate template variables
 */
function interpolateTemplate(template: string, variables: Record<string, unknown>): string {
  return template.replace(/\{\{(\w+)\}\}/g, (_, key) => {
    const value = variables[key];
    return value !== undefined ? String(value) : `{{${key}}}`;
  });
}

/**
 * Extract value from path (e.g., "response.data.id")
 */
function extractValueFromPath(obj: unknown, path: string): unknown {
  const parts = path.split(".");
  let current = obj;

  for (const part of parts) {
    if (current === null || current === undefined) return undefined;
    if (typeof current !== "object") return undefined;
    current = (current as Record<string, unknown>)[part];
  }

  return current;
}
