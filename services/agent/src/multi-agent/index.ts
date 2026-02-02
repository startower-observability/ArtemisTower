/**
 * Multi-Agent System
 *
 * A complete multi-agent orchestration framework for Artemis Tower.
 *
 * Features:
 * - Role-based agents (Main, Coder, Researcher, Analyst, Writer)
 * - Parallel task execution with agent pool
 * - Intelligent task routing and dispatching
 * - Result aggregation and synthesis
 * - Workflow execution support
 *
 * @module multi-agent
 */

// Types and utilities
export {
  // Agent roles
  type AgentRole,
  type RoleConfig,
  ROLE_CONFIGS,
  // Task types
  type TaskType,
  type TaskPriority,
  type TaskStatus,
  type DelegatedTask,
  type TaskResult,
  type TaskArtifact,
  // Pool types
  type PooledAgentConfig,
  type AgentPoolStats,
  // Coordinator types
  type CoordinationStrategy,
  type CoordinatorConfig,
  DEFAULT_COORDINATOR_CONFIG,
  // Events
  type MultiAgentEvent,
  type MultiAgentEventHandler,
  // Schemas for validation
  TaskPrioritySchema,
  TaskTypeSchema,
  TaskStatusSchema,
  AgentRoleSchema,
  TaskArtifactSchema,
  TaskResultSchema,
  DelegatedTaskSchema,
  // Utility functions
  createTaskId,
  createAgentInstanceId,
  getRoleForTaskType,
  inferTaskType,
  calculateTaskPriority,
  createDelegatedTask,
} from "./types.js";

// Agent roles and team management
export {
  type RoleAgentOptions,
  type RoleAgent,
  type RoleAgentStats,
  type AgentTeamConfig,
  type AgentTeam,
  type AgentTeamStats,
  createRoleAgent,
  createRoleAgents,
  createAgentTeam,
  getRoleDisplayName,
  getRoleDescription,
  roleCanHandleTaskType,
} from "./roles.js";

// Agent pool for parallel execution
export {
  type AgentPoolConfig,
  type AgentPool,
  DEFAULT_POOL_CONFIG,
  createAgentPool,
} from "./pool.js";

// Task dispatcher for routing
export {
  type LoadBalancingStrategy,
  type RoutingRule,
  type RoutingCondition,
  type TaskDispatcherConfig,
  type TaskDispatcher,
  type RoutingDecision,
  type DispatcherStats,
  type AgentSelector,
  DEFAULT_DISPATCHER_CONFIG,
  createTaskDispatcher,
  createDefaultRoutingRules,
} from "./dispatcher.js";

// Agent coordinator for orchestration
export {
  type AgentCoordinatorConfig,
  type AgentCoordinator,
  type CoordinationResult,
  type Workflow,
  type WorkflowStep,
  type CoordinatorStats,
  createAgentCoordinator,
} from "./coordinator.js";
