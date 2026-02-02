/**
 * Task Dispatcher
 *
 * Routes tasks to appropriate agents based on task type, agent availability,
 * and load balancing strategies.
 */

import type { AgentPool } from "./pool.js";
import type { AgentTeam, RoleAgent } from "./roles.js";
import {
  type AgentRole,
  type DelegatedTask,
  ROLE_CONFIGS,
  type TaskPriority,
  type TaskType,
  createDelegatedTask,
  getRoleForTaskType,
  inferTaskType,
} from "./types.js";

// =============================================================================
// Dispatcher Configuration
// =============================================================================

/**
 * Load balancing strategies
 */
export type LoadBalancingStrategy =
  | "round-robin" // Rotate through agents
  | "least-busy" // Pick agent with fewest running tasks
  | "fastest" // Pick agent with lowest average duration
  | "random"; // Random selection

/**
 * Task routing rules
 */
export interface RoutingRule {
  /** Rule name for identification */
  name: string;
  /** Priority (higher = evaluated first) */
  priority: number;
  /** Condition to match */
  condition: RoutingCondition;
  /** Target role or agent */
  target: AgentRole | string;
  /** Override task properties */
  overrides?: Partial<DelegatedTask>;
}

/**
 * Routing condition
 */
export type RoutingCondition =
  | { type: "task-type"; taskType: TaskType }
  | { type: "keyword"; keywords: string[] }
  | { type: "pattern"; pattern: RegExp }
  | { type: "priority"; minPriority: TaskPriority }
  | { type: "custom"; fn: (task: DelegatedTask) => boolean };

/**
 * Dispatcher configuration
 */
export interface TaskDispatcherConfig {
  /** Load balancing strategy */
  strategy: LoadBalancingStrategy;
  /** Custom routing rules */
  rules: RoutingRule[];
  /** Enable task splitting for complex tasks */
  enableTaskSplitting: boolean;
  /** Maximum subtasks when splitting */
  maxSubtasks: number;
  /** Enable priority boosting for waiting tasks */
  priorityBoosting: boolean;
  /** Boost interval in ms */
  boostIntervalMs: number;
}

/**
 * Default dispatcher configuration
 */
export const DEFAULT_DISPATCHER_CONFIG: TaskDispatcherConfig = {
  strategy: "least-busy",
  rules: [],
  enableTaskSplitting: true,
  maxSubtasks: 5,
  priorityBoosting: true,
  boostIntervalMs: 30000,
};

// =============================================================================
// Task Dispatcher Interface
// =============================================================================

/**
 * Task dispatcher for routing and delegation
 */
export interface TaskDispatcher {
  /** Dispatch a task to the pool */
  dispatch(task: DelegatedTask): Promise<void>;

  /** Create and dispatch a task from description */
  createAndDispatch(
    description: string,
    instructions: string,
    options?: Partial<DelegatedTask>
  ): Promise<DelegatedTask>;

  /** Dispatch multiple tasks */
  dispatchBatch(tasks: DelegatedTask[]): Promise<void>;

  /** Split a complex task into subtasks */
  splitTask(task: DelegatedTask): Promise<DelegatedTask[]>;

  /** Get routing decision for a task */
  getRouting(task: DelegatedTask): RoutingDecision;

  /** Add a routing rule */
  addRule(rule: RoutingRule): void;

  /** Remove a routing rule */
  removeRule(name: string): boolean;

  /** Get dispatcher statistics */
  getStats(): DispatcherStats;

  /** Get agent selector function */
  getAgentSelector(): AgentSelector;
}

/**
 * Routing decision
 */
export interface RoutingDecision {
  /** Target role */
  role: AgentRole;
  /** Specific agent ID if applicable */
  agentId?: string | undefined;
  /** Rule that matched */
  matchedRule?: string | undefined;
  /** Confidence score (0-1) */
  confidence: number;
  /** Alternative roles */
  alternatives: AgentRole[];
}

/**
 * Dispatcher statistics
 */
export interface DispatcherStats {
  totalDispatched: number;
  dispatchedByRole: Record<AgentRole, number>;
  dispatchedByType: Record<TaskType, number>;
  splitTasks: number;
  ruleMatches: Record<string, number>;
  avgRoutingTimeMs: number;
}

/**
 * Agent selector function type
 */
export type AgentSelector = (team: AgentTeam, role: AgentRole) => RoleAgent | null;

// =============================================================================
// Task Dispatcher Implementation
// =============================================================================

/**
 * Create a task dispatcher
 */
export function createTaskDispatcher(
  pool: AgentPool,
  config: Partial<TaskDispatcherConfig> = {}
): TaskDispatcher {
  const dispatcherConfig = { ...DEFAULT_DISPATCHER_CONFIG, ...config };
  const rules = [...dispatcherConfig.rules];

  // Statistics
  const stats: DispatcherStats = {
    totalDispatched: 0,
    dispatchedByRole: {
      main: 0,
      coder: 0,
      researcher: 0,
      analyst: 0,
      writer: 0,
    },
    dispatchedByType: {
      orchestration: 0,
      synthesis: 0,
      code_write: 0,
      code_debug: 0,
      code_refactor: 0,
      code_review: 0,
      research: 0,
      fact_check: 0,
      documentation: 0,
      analysis: 0,
      pattern_recognition: 0,
      risk_assessment: 0,
      report: 0,
      content: 0,
      generic: 0,
    },
    splitTasks: 0,
    ruleMatches: {},
    avgRoutingTimeMs: 0,
  };

  let totalRoutingTime = 0;
  let routingCount = 0;

  // Round-robin index per role
  const roundRobinIndex: Record<AgentRole, number> = {
    main: 0,
    coder: 0,
    researcher: 0,
    analyst: 0,
    writer: 0,
  };

  // Get routing for a task
  function getRouting(task: DelegatedTask): RoutingDecision {
    const startTime = Date.now();

    // Check custom rules first (sorted by priority)
    const sortedRules = [...rules].sort((a, b) => b.priority - a.priority);

    for (const rule of sortedRules) {
      if (matchesCondition(task, rule.condition)) {
        // Track rule matches
        stats.ruleMatches[rule.name] = (stats.ruleMatches[rule.name] ?? 0) + 1;

        const targetRole = isAgentRole(rule.target)
          ? rule.target
          : inferRoleFromAgentId(rule.target);

        return {
          role: targetRole,
          agentId: isAgentRole(rule.target) ? undefined : rule.target,
          matchedRule: rule.name,
          confidence: 1.0,
          alternatives: getAlternativeRoles(targetRole, task.type),
        };
      }
    }

    // Default routing based on task type
    const defaultRole = task.assignedRole ?? getRoleForTaskType(task.type);

    totalRoutingTime += Date.now() - startTime;
    routingCount++;
    stats.avgRoutingTimeMs = totalRoutingTime / routingCount;

    return {
      role: defaultRole,
      confidence: 0.8,
      alternatives: getAlternativeRoles(defaultRole, task.type),
    };
  }

  // Select best agent based on strategy
  function selectAgent(team: AgentTeam, role: AgentRole): RoleAgent | null {
    const availableAgents = team.getAvailableAgents(role);
    if (availableAgents.length === 0) return null;

    switch (dispatcherConfig.strategy) {
      case "round-robin": {
        const idx = roundRobinIndex[role] % availableAgents.length;
        roundRobinIndex[role]++;
        return availableAgents[idx] ?? null;
      }

      case "least-busy": {
        // Since all are available, pick randomly or by tasks completed (for even distribution)
        return availableAgents.reduce((best, agent) => {
          return agent.stats.tasksCompleted < best.stats.tasksCompleted ? agent : best;
        });
      }

      case "fastest": {
        return availableAgents.reduce((best, agent) => {
          // Lower average duration is better
          const agentAvg = agent.stats.avgDurationMs || Number.POSITIVE_INFINITY;
          const bestAvg = best.stats.avgDurationMs || Number.POSITIVE_INFINITY;
          return agentAvg < bestAvg ? agent : best;
        });
      }

      case "random": {
        const idx = Math.floor(Math.random() * availableAgents.length);
        return availableAgents[idx] ?? null;
      }

      default:
        return availableAgents[0] ?? null;
    }
  }

  return {
    async dispatch(task: DelegatedTask): Promise<void> {
      const routing = getRouting(task);

      // Update task with routing decision
      task.assignedRole = routing.role;
      if (routing.agentId) {
        task.assignedAgentId = routing.agentId;
      }

      // Update stats
      stats.totalDispatched++;
      stats.dispatchedByRole[routing.role]++;
      stats.dispatchedByType[task.type]++;

      // Submit to pool (async, don't wait for result)
      pool.submit(task).catch((error) => {
        console.error(`Task ${task.id} dispatch error:`, error);
      });
    },

    async createAndDispatch(
      description: string,
      instructions: string,
      options?: Partial<DelegatedTask>
    ): Promise<DelegatedTask> {
      const task = createDelegatedTask(description, instructions, options);
      await this.dispatch(task);
      return task;
    },

    async dispatchBatch(tasks: DelegatedTask[]): Promise<void> {
      // Route all tasks
      for (const task of tasks) {
        const routing = getRouting(task);
        task.assignedRole = routing.role;
      }

      // Group by role for efficient dispatching
      const byRole = new Map<AgentRole, DelegatedTask[]>();
      for (const task of tasks) {
        const role = task.assignedRole ?? "main";
        const existing = byRole.get(role) ?? [];
        existing.push(task);
        byRole.set(role, existing);
      }

      // Dispatch all tasks
      const dispatchPromises = tasks.map((task) => this.dispatch(task));
      await Promise.all(dispatchPromises);
    },

    async splitTask(task: DelegatedTask): Promise<DelegatedTask[]> {
      if (!dispatcherConfig.enableTaskSplitting) {
        return [task];
      }

      // Analyze task to determine if splitting is beneficial
      const subtasks = analyzeAndSplit(task, dispatcherConfig.maxSubtasks);

      if (subtasks.length > 1) {
        stats.splitTasks++;
      }

      return subtasks;
    },

    getRouting,

    addRule(rule: RoutingRule): void {
      // Remove existing rule with same name
      const existingIdx = rules.findIndex((r) => r.name === rule.name);
      if (existingIdx >= 0) {
        rules.splice(existingIdx, 1);
      }
      rules.push(rule);
    },

    removeRule(name: string): boolean {
      const idx = rules.findIndex((r) => r.name === name);
      if (idx >= 0) {
        rules.splice(idx, 1);
        return true;
      }
      return false;
    },

    getStats(): DispatcherStats {
      return { ...stats };
    },

    getAgentSelector(): AgentSelector {
      return selectAgent;
    },
  };
}

// =============================================================================
// Helper Functions
// =============================================================================

/**
 * Check if a string is an AgentRole
 */
function isAgentRole(value: string): value is AgentRole {
  return value in ROLE_CONFIGS;
}

/**
 * Infer role from agent ID
 */
function inferRoleFromAgentId(agentId: string): AgentRole {
  // Agent IDs are formatted as: role_timestamp_random
  const parts = agentId.split("_");
  const role = parts[0];
  if (role && isAgentRole(role)) {
    return role;
  }
  return "main";
}

/**
 * Get alternative roles for a task
 */
function getAlternativeRoles(primaryRole: AgentRole, taskType: TaskType): AgentRole[] {
  const alternatives: AgentRole[] = [];

  // Find other roles that can handle this task type
  for (const [role, config] of Object.entries(ROLE_CONFIGS)) {
    if (role !== primaryRole && config.taskTypes.includes(taskType)) {
      alternatives.push(role as AgentRole);
    }
  }

  // Main can always be a fallback
  if (primaryRole !== "main" && !alternatives.includes("main")) {
    alternatives.push("main");
  }

  return alternatives;
}

/**
 * Check if task matches a routing condition
 */
function matchesCondition(task: DelegatedTask, condition: RoutingCondition): boolean {
  switch (condition.type) {
    case "task-type":
      return task.type === condition.taskType;

    case "keyword": {
      const lowerDesc = task.description.toLowerCase();
      const lowerInst = task.instructions.toLowerCase();
      return condition.keywords.some(
        (kw) => lowerDesc.includes(kw.toLowerCase()) || lowerInst.includes(kw.toLowerCase())
      );
    }

    case "pattern":
      return condition.pattern.test(task.description) || condition.pattern.test(task.instructions);

    case "priority": {
      const priorityOrder: TaskPriority[] = ["low", "normal", "high", "critical"];
      const taskPriorityIdx = priorityOrder.indexOf(task.priority);
      const minPriorityIdx = priorityOrder.indexOf(condition.minPriority);
      return taskPriorityIdx >= minPriorityIdx;
    }

    case "custom":
      return condition.fn(task);

    default:
      return false;
  }
}

/**
 * Analyze and split a complex task into subtasks
 */
function analyzeAndSplit(task: DelegatedTask, maxSubtasks: number): DelegatedTask[] {
  const instructions = task.instructions.toLowerCase();

  // Check for list patterns
  const listMatches = task.instructions.match(/(?:^|\n)\s*(?:\d+\.|[-*•])\s+.+/gm);

  if (listMatches && listMatches.length > 1 && listMatches.length <= maxSubtasks) {
    // Split by list items
    return listMatches.map((item, idx) => {
      const cleanItem = item.replace(/^\s*(?:\d+\.|[-*•])\s+/, "").trim();
      const subtaskType = inferTaskType(cleanItem);

      return createDelegatedTask(`${task.description} - Part ${idx + 1}`, cleanItem, {
        parentId: task.id,
        type: subtaskType,
        priority: task.priority,
        dependsOn: idx > 0 ? [`${task.id}-sub-${idx - 1}`] : [],
        metadata: {
          ...task.metadata,
          isSubtask: true,
          subtaskIndex: idx,
        },
      });
    });
  }

  // Check for "and" / "then" patterns
  const sequentialPatterns = /\b(and then|after that|next|finally)\b/i;
  if (sequentialPatterns.test(instructions)) {
    const parts = task.instructions.split(sequentialPatterns).filter((p) => p.trim());

    if (parts.length > 1 && parts.length <= maxSubtasks) {
      return parts.map((part, idx) => {
        const cleanPart = part.trim();
        const subtaskType = inferTaskType(cleanPart);

        return createDelegatedTask(`${task.description} - Step ${idx + 1}`, cleanPart, {
          parentId: task.id,
          type: subtaskType,
          priority: task.priority,
          dependsOn: idx > 0 ? [`${task.id}-sub-${idx - 1}`] : [],
          metadata: {
            ...task.metadata,
            isSubtask: true,
            subtaskIndex: idx,
          },
        });
      });
    }
  }

  // No splitting needed
  return [task];
}

/**
 * Create pre-built routing rules
 */
export function createDefaultRoutingRules(): RoutingRule[] {
  return [
    // High priority coding tasks go to coder
    {
      name: "urgent-coding",
      priority: 100,
      condition: {
        type: "custom",
        fn: (task) =>
          (task.priority === "critical" || task.priority === "high") &&
          ["code_write", "code_debug", "code_refactor"].includes(task.type),
      },
      target: "coder",
    },

    // Research tasks go to researcher
    {
      name: "research-tasks",
      priority: 50,
      condition: { type: "task-type", taskType: "research" },
      target: "researcher",
    },

    // Documentation tasks go to writer
    {
      name: "documentation",
      priority: 50,
      condition: { type: "task-type", taskType: "documentation" },
      target: "writer",
    },

    // Analysis tasks go to analyst
    {
      name: "analysis",
      priority: 50,
      condition: { type: "task-type", taskType: "analysis" },
      target: "analyst",
    },

    // Security-related keywords go to analyst
    {
      name: "security-analysis",
      priority: 75,
      condition: { type: "keyword", keywords: ["security", "vulnerability", "audit", "risk"] },
      target: "analyst",
    },
  ];
}
