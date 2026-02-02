/**
 * Multi-Agent Types and Interfaces
 *
 * Defines the type system for multi-agent orchestration including:
 * - Agent roles (Main, Coder, Researcher)
 * - Task delegation
 * - Inter-agent communication
 * - Parallel execution
 */

import { z } from "zod";
import type { AgentConfig, TokenUsage } from "../types.js";

// Re-export AgentRunResult for external use
export type { AgentRunResult } from "../types.js";

// =============================================================================
// Agent Roles
// =============================================================================

/**
 * Available agent roles in the multi-agent system
 */
export type AgentRole = "main" | "coder" | "researcher" | "analyst" | "writer";

/**
 * Role-specific configuration
 */
export interface RoleConfig {
  /** Role identifier */
  role: AgentRole;
  /** Display name */
  name: string;
  /** Role description */
  description: string;
  /** System prompt for this role */
  systemPrompt: string;
  /** Tools this role can use */
  allowedTools: string[];
  /** Tools this role cannot use */
  disallowedTools: string[];
  /** Preferred model for this role */
  preferredModel?: string;
  /** Max concurrent tasks for this role */
  maxConcurrentTasks: number;
  /** Task types this role handles */
  taskTypes: TaskType[];
}

/**
 * Built-in role configurations
 */
export const ROLE_CONFIGS: Record<AgentRole, RoleConfig> = {
  main: {
    role: "main",
    name: "Main Agent",
    description: "Orchestrates tasks, delegates to specialized agents, and synthesizes results",
    systemPrompt: `You are the Main Agent, responsible for orchestrating complex tasks.

Your responsibilities:
1. Analyze incoming requests and break them into sub-tasks
2. Delegate sub-tasks to specialized agents (Coder, Researcher, Analyst, Writer)
3. Coordinate parallel execution when tasks are independent
4. Synthesize results from multiple agents into coherent responses
5. Handle errors and retry or reassign failed tasks

When delegating:
- Use "coder" for code-related tasks (writing, debugging, refactoring)
- Use "researcher" for information gathering and web searches
- Use "analyst" for data analysis and pattern recognition
- Use "writer" for documentation and content creation

Always explain your delegation decisions and coordinate results effectively.`,
    allowedTools: ["think", "delegate_task", "query_agent", "synthesize_results"],
    disallowedTools: [],
    maxConcurrentTasks: 1,
    taskTypes: ["orchestration", "synthesis"],
  },

  coder: {
    role: "coder",
    name: "Coder Agent",
    description: "Handles all programming tasks including writing, debugging, and refactoring code",
    systemPrompt: `You are the Coder Agent, a specialized programming assistant.

Your expertise:
1. Writing clean, efficient, well-documented code
2. Debugging and fixing errors
3. Refactoring and optimization
4. Code review and best practices
5. Understanding complex codebases

Guidelines:
- Always explain your code changes
- Follow language-specific conventions
- Write tests when appropriate
- Consider edge cases and error handling
- Use TypeScript/JavaScript best practices for this project

You work as part of a multi-agent team. Focus only on coding tasks assigned to you.`,
    allowedTools: ["read_file", "write_file", "list_directory", "shell", "think"],
    disallowedTools: ["web_search", "browser_fetch"],
    preferredModel: "claude-3-5-sonnet-20241022",
    maxConcurrentTasks: 3,
    taskTypes: ["code_write", "code_debug", "code_refactor", "code_review"],
  },

  researcher: {
    role: "researcher",
    name: "Researcher Agent",
    description:
      "Gathers information from the web, analyzes sources, and provides research summaries",
    systemPrompt: `You are the Researcher Agent, specialized in information gathering and analysis.

Your expertise:
1. Web searches and information retrieval
2. Source evaluation and fact-checking
3. Summarizing complex information
4. Finding relevant documentation
5. Comparing multiple sources

Guidelines:
- Cite your sources when providing information
- Distinguish between facts and opinions
- Note when information may be outdated
- Provide multiple perspectives when relevant
- Be thorough but concise in summaries

You work as part of a multi-agent team. Focus only on research tasks assigned to you.`,
    allowedTools: ["web_search", "browser_fetch", "think", "read_file"],
    disallowedTools: ["write_file", "shell"],
    preferredModel: "gpt-4o",
    maxConcurrentTasks: 5,
    taskTypes: ["research", "fact_check", "documentation"],
  },

  analyst: {
    role: "analyst",
    name: "Analyst Agent",
    description: "Analyzes data, identifies patterns, and provides insights",
    systemPrompt: `You are the Analyst Agent, specialized in data analysis and pattern recognition.

Your expertise:
1. Data analysis and interpretation
2. Pattern recognition
3. Statistical insights
4. Trend identification
5. Risk assessment

Guidelines:
- Support conclusions with data
- Identify key metrics and KPIs
- Highlight anomalies and outliers
- Provide actionable insights
- Use clear visualizations when possible

You work as part of a multi-agent team. Focus only on analysis tasks assigned to you.`,
    allowedTools: ["read_file", "think", "shell"],
    disallowedTools: ["write_file", "web_search"],
    maxConcurrentTasks: 3,
    taskTypes: ["analysis", "pattern_recognition", "risk_assessment"],
  },

  writer: {
    role: "writer",
    name: "Writer Agent",
    description: "Creates documentation, reports, and other written content",
    systemPrompt: `You are the Writer Agent, specialized in creating clear, professional content.

Your expertise:
1. Technical documentation
2. Reports and summaries
3. User guides and tutorials
4. API documentation
5. Blog posts and articles

Guidelines:
- Write clearly and concisely
- Structure content logically
- Use appropriate formatting
- Tailor tone to the audience
- Proofread for errors

You work as part of a multi-agent team. Focus only on writing tasks assigned to you.`,
    allowedTools: ["read_file", "write_file", "think"],
    disallowedTools: ["shell", "web_search"],
    maxConcurrentTasks: 3,
    taskTypes: ["documentation", "report", "content"],
  },
};

// =============================================================================
// Task Types
// =============================================================================

/**
 * Types of tasks that can be delegated
 */
export type TaskType =
  | "orchestration"
  | "synthesis"
  | "code_write"
  | "code_debug"
  | "code_refactor"
  | "code_review"
  | "research"
  | "fact_check"
  | "documentation"
  | "analysis"
  | "pattern_recognition"
  | "risk_assessment"
  | "report"
  | "content"
  | "generic";

/**
 * Task priority levels
 */
export type TaskPriority = "low" | "normal" | "high" | "critical";

/**
 * Task status in the execution lifecycle
 */
export type TaskStatus =
  | "pending"
  | "queued"
  | "assigned"
  | "running"
  | "completed"
  | "failed"
  | "cancelled"
  | "retrying";

/**
 * A delegated task
 */
export interface DelegatedTask {
  /** Unique task ID */
  id: string;
  /** Parent task ID (for subtasks) */
  parentId?: string | undefined;
  /** Task type for routing */
  type: TaskType;
  /** Task priority */
  priority: TaskPriority;
  /** Task description/goal */
  description: string;
  /** Detailed instructions */
  instructions: string;
  /** Input data/context */
  input: Record<string, unknown>;
  /** Assigned agent role */
  assignedRole?: AgentRole | undefined;
  /** Assigned agent instance ID */
  assignedAgentId?: string | undefined;
  /** Task dependencies (must complete first) */
  dependsOn: string[];
  /** Current status */
  status: TaskStatus;
  /** Creation timestamp */
  createdAt: number;
  /** Start timestamp */
  startedAt?: number | undefined;
  /** Completion timestamp */
  completedAt?: number | undefined;
  /** Task result */
  result?: TaskResult | undefined;
  /** Retry count */
  retryCount: number;
  /** Max retries allowed */
  maxRetries: number;
  /** Timeout in ms */
  timeoutMs: number;
  /** Metadata */
  metadata: Record<string, unknown>;
}

/**
 * Result of a completed task
 */
export interface TaskResult {
  /** Whether the task succeeded */
  success: boolean;
  /** Output data */
  output: unknown;
  /** Error message if failed */
  error?: string | undefined;
  /** Token usage */
  tokenUsage: TokenUsage;
  /** Duration in ms */
  durationMs: number;
  /** Agent that completed the task */
  agentId: string;
  /** Artifacts produced */
  artifacts: TaskArtifact[];
}

/**
 * Artifact produced by a task
 */
export interface TaskArtifact {
  /** Artifact type */
  type: "file" | "code" | "data" | "report" | "other";
  /** Artifact name */
  name: string;
  /** Artifact content or path */
  content: string;
  /** MIME type */
  mimeType?: string | undefined;
}

// =============================================================================
// Zod Schemas for Validation
// =============================================================================

export const TaskPrioritySchema = z.enum(["low", "normal", "high", "critical"]);
export const TaskTypeSchema = z.enum([
  "orchestration",
  "synthesis",
  "code_write",
  "code_debug",
  "code_refactor",
  "code_review",
  "research",
  "fact_check",
  "documentation",
  "analysis",
  "pattern_recognition",
  "risk_assessment",
  "report",
  "content",
  "generic",
]);
export const TaskStatusSchema = z.enum([
  "pending",
  "queued",
  "assigned",
  "running",
  "completed",
  "failed",
  "cancelled",
  "retrying",
]);
export const AgentRoleSchema = z.enum(["main", "coder", "researcher", "analyst", "writer"]);

export const TaskArtifactSchema = z.object({
  type: z.enum(["file", "code", "data", "report", "other"]),
  name: z.string().min(1),
  content: z.string(),
  mimeType: z.string().optional(),
});

export const TaskResultSchema = z.object({
  success: z.boolean(),
  output: z.unknown(),
  error: z.string().optional(),
  tokenUsage: z.object({
    promptTokens: z.number(),
    completionTokens: z.number(),
    totalTokens: z.number(),
  }),
  durationMs: z.number(),
  agentId: z.string(),
  artifacts: z.array(TaskArtifactSchema),
});

export const DelegatedTaskSchema = z.object({
  id: z.string().min(1),
  parentId: z.string().optional(),
  type: TaskTypeSchema,
  priority: TaskPrioritySchema,
  description: z.string().min(1),
  instructions: z.string(),
  input: z.record(z.string(), z.unknown()),
  assignedRole: AgentRoleSchema.optional(),
  assignedAgentId: z.string().optional(),
  dependsOn: z.array(z.string()),
  status: TaskStatusSchema,
  createdAt: z.number(),
  startedAt: z.number().optional(),
  completedAt: z.number().optional(),
  result: TaskResultSchema.optional(),
  retryCount: z.number().int().min(0),
  maxRetries: z.number().int().min(0),
  timeoutMs: z.number().int().positive(),
  metadata: z.record(z.string(), z.unknown()),
});

// =============================================================================
// Agent Pool Types
// =============================================================================

/**
 * Configuration for an agent in the pool
 */
export interface PooledAgentConfig extends Omit<AgentConfig, "id" | "name" | "sessionId"> {
  /** Role this agent is configured for */
  role: AgentRole;
  /** Whether this agent is currently busy */
  busy: boolean;
  /** Current task ID if busy */
  currentTaskId?: string | undefined;
  /** Total tasks completed */
  tasksCompleted: number;
  /** Total tasks failed */
  tasksFailed: number;
  /** Average task duration */
  avgDurationMs: number;
}

/**
 * Agent pool statistics
 */
export interface AgentPoolStats {
  /** Total agents in pool */
  totalAgents: number;
  /** Agents by role */
  agentsByRole: Record<AgentRole, number>;
  /** Busy agents by role */
  busyByRole: Record<AgentRole, number>;
  /** Available agents by role */
  availableByRole: Record<AgentRole, number>;
  /** Total tasks completed */
  totalTasksCompleted: number;
  /** Total tasks failed */
  totalTasksFailed: number;
  /** Average task duration */
  avgTaskDurationMs: number;
  /** Tasks currently running */
  runningTasks: number;
  /** Tasks in queue */
  queuedTasks: number;
}

// =============================================================================
// Coordinator Types
// =============================================================================

/**
 * Coordination strategy for multi-agent execution
 */
export type CoordinationStrategy =
  | "sequential" // Execute tasks one by one
  | "parallel" // Execute independent tasks in parallel
  | "pipeline" // Chain tasks with dependencies
  | "swarm"; // Dynamic task assignment based on load

/**
 * Coordinator configuration
 */
export interface CoordinatorConfig {
  /** Coordination strategy */
  strategy: CoordinationStrategy;
  /** Max concurrent tasks across all agents */
  maxConcurrentTasks: number;
  /** Default task timeout in ms */
  defaultTimeoutMs: number;
  /** Default max retries */
  defaultMaxRetries: number;
  /** Enable load balancing */
  loadBalancing: boolean;
  /** Enable task prioritization */
  prioritization: boolean;
  /** Enable result caching */
  resultCaching: boolean;
  /** Cache TTL in ms */
  cacheTtlMs: number;
}

/**
 * Default coordinator configuration
 */
export const DEFAULT_COORDINATOR_CONFIG: CoordinatorConfig = {
  strategy: "parallel",
  maxConcurrentTasks: 10,
  defaultTimeoutMs: 120000,
  defaultMaxRetries: 2,
  loadBalancing: true,
  prioritization: true,
  resultCaching: true,
  cacheTtlMs: 300000, // 5 minutes
};

// =============================================================================
// Events
// =============================================================================

/**
 * Multi-agent system events
 */
export type MultiAgentEvent =
  | { type: "task_created"; task: DelegatedTask }
  | { type: "task_assigned"; task: DelegatedTask; agentId: string }
  | { type: "task_started"; taskId: string; agentId: string }
  | { type: "task_progress"; taskId: string; progress: number; message: string }
  | { type: "task_completed"; taskId: string; result: TaskResult }
  | { type: "task_failed"; taskId: string; error: string; willRetry: boolean }
  | { type: "task_cancelled"; taskId: string; reason: string }
  | { type: "agent_busy"; agentId: string; taskId: string }
  | { type: "agent_available"; agentId: string }
  | { type: "agent_error"; agentId: string; error: string }
  | { type: "coordination_complete"; taskIds: string[]; aggregatedResult: unknown }
  | { type: "pool_stats"; stats: AgentPoolStats };

/**
 * Event handler type
 */
export type MultiAgentEventHandler = (event: MultiAgentEvent) => void | Promise<void>;

// =============================================================================
// Utility Functions
// =============================================================================

/**
 * Generate a unique task ID
 */
export function createTaskId(): string {
  return `task_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Generate a unique agent instance ID
 */
export function createAgentInstanceId(role: AgentRole): string {
  return `${role}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
}

/**
 * Get the best role for a task type
 */
export function getRoleForTaskType(taskType: TaskType): AgentRole {
  for (const [role, config] of Object.entries(ROLE_CONFIGS)) {
    if (config.taskTypes.includes(taskType)) {
      return role as AgentRole;
    }
  }
  return "main"; // Default to main for unknown task types
}

/**
 * Infer task type from description using keyword matching
 */
export function inferTaskType(description: string): TaskType {
  const lower = description.toLowerCase();

  // Code-related
  if (
    /\b(write|create|implement|add|build)\b.*\b(code|function|class|module|component)\b/.test(lower)
  ) {
    return "code_write";
  }
  if (/\b(debug|fix|resolve|troubleshoot)\b.*\b(error|bug|issue|problem)\b/.test(lower)) {
    return "code_debug";
  }
  if (/\b(refactor|optimize|improve|clean)\b.*\b(code|function|class)\b/.test(lower)) {
    return "code_refactor";
  }
  if (/\b(review|check|audit)\b.*\b(code|pull|pr|merge)\b/.test(lower)) {
    return "code_review";
  }

  // Research-related
  if (/\b(search|find|look up|research|investigate)\b/.test(lower)) {
    return "research";
  }
  if (/\b(verify|fact.?check|confirm|validate)\b/.test(lower)) {
    return "fact_check";
  }

  // Analysis-related
  if (/\b(analyze|analyse|examine|inspect)\b/.test(lower)) {
    return "analysis";
  }
  if (/\b(pattern|trend|correlation)\b/.test(lower)) {
    return "pattern_recognition";
  }
  if (/\b(risk|security|vulnerability)\b/.test(lower)) {
    return "risk_assessment";
  }

  // Writing-related
  if (/\b(document|documentation|readme|guide)\b/.test(lower)) {
    return "documentation";
  }
  if (/\b(report|summary|overview)\b/.test(lower)) {
    return "report";
  }
  if (/\b(write|draft|compose|create)\b.*\b(content|article|post|text)\b/.test(lower)) {
    return "content";
  }

  // Orchestration
  if (/\b(coordinate|orchestrate|manage|delegate)\b/.test(lower)) {
    return "orchestration";
  }
  if (/\b(combine|synthesize|merge|aggregate)\b/.test(lower)) {
    return "synthesis";
  }

  return "generic";
}

/**
 * Calculate task priority based on keywords and context
 */
export function calculateTaskPriority(
  description: string,
  metadata: Record<string, unknown> = {}
): TaskPriority {
  const lower = description.toLowerCase();

  // Critical priority indicators
  if (/\b(urgent|critical|emergency|asap|immediately)\b/.test(lower)) {
    return "critical";
  }
  if (metadata.blocking === true || metadata.urgent === true) {
    return "critical";
  }

  // High priority indicators
  if (/\b(important|priority|soon|quickly)\b/.test(lower)) {
    return "high";
  }
  if (metadata.priority === "high") {
    return "high";
  }

  // Low priority indicators
  if (/\b(whenever|eventually|later|low.?priority|optional)\b/.test(lower)) {
    return "low";
  }
  if (metadata.priority === "low") {
    return "low";
  }

  return "normal";
}

/**
 * Create a new delegated task
 */
export function createDelegatedTask(
  description: string,
  instructions: string,
  options: Partial<DelegatedTask> = {}
): DelegatedTask {
  const taskType = options.type ?? inferTaskType(description);
  const priority = options.priority ?? calculateTaskPriority(description, options.metadata);

  return {
    id: createTaskId(),
    type: taskType,
    priority,
    description,
    instructions,
    input: options.input ?? {},
    dependsOn: options.dependsOn ?? [],
    status: "pending",
    createdAt: Date.now(),
    retryCount: 0,
    maxRetries: options.maxRetries ?? 2,
    timeoutMs: options.timeoutMs ?? 120000,
    metadata: options.metadata ?? {},
    parentId: options.parentId,
    assignedRole: options.assignedRole ?? getRoleForTaskType(taskType),
  };
}
