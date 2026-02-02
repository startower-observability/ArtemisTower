/**
 * Agent Roles
 *
 * Factory functions to create role-specific agents with appropriate
 * configurations, tools, and system prompts.
 */

import type { Agent } from "../agent.js";
import { createAgent } from "../agent.js";
import type { ToolRegistry } from "../tools/index.js";
import type { LLMProviderConfig } from "../types.js";
import { type AgentRole, ROLE_CONFIGS, type RoleConfig, createAgentInstanceId } from "./types.js";

// =============================================================================
// Role Agent Options
// =============================================================================

/**
 * Options for creating a role-based agent
 */
export interface RoleAgentOptions {
  /** Role to create agent for */
  role: AgentRole;
  /** LLM configuration */
  llm: LLMProviderConfig;
  /** Session ID for memory */
  sessionId: string;
  /** Custom tool registry (optional) */
  toolRegistry?: ToolRegistry;
  /** Override system prompt */
  systemPromptOverride?: string;
  /** Additional system prompt context */
  systemPromptAppend?: string;
  /** Override allowed tools */
  allowedToolsOverride?: string[];
  /** Additional metadata */
  metadata?: Record<string, unknown>;
}

/**
 * Extended agent with role information
 */
export interface RoleAgent {
  /** The underlying agent */
  agent: Agent;
  /** Agent instance ID */
  id: string;
  /** Agent role */
  role: AgentRole;
  /** Role configuration */
  roleConfig: RoleConfig;
  /** Whether agent is currently busy */
  busy: boolean;
  /** Current task ID if busy */
  currentTaskId: string | null;
  /** Statistics */
  stats: RoleAgentStats;
  /** Metadata */
  metadata: Record<string, unknown>;
  /** Mark agent as busy with a task */
  markBusy(taskId: string): void;
  /** Mark agent as available */
  markAvailable(): void;
  /** Record task completion */
  recordCompletion(durationMs: number): void;
  /** Record task failure */
  recordFailure(): void;
}

/**
 * Agent statistics
 */
export interface RoleAgentStats {
  tasksCompleted: number;
  tasksFailed: number;
  totalDurationMs: number;
  avgDurationMs: number;
  lastActiveAt: number | null;
}

// =============================================================================
// Role Agent Factory
// =============================================================================

/**
 * Create a role-based agent
 */
export function createRoleAgent(options: RoleAgentOptions): RoleAgent {
  const roleConfig = ROLE_CONFIGS[options.role];
  const id = createAgentInstanceId(options.role);

  // Build system prompt
  let systemPrompt = options.systemPromptOverride ?? roleConfig.systemPrompt;
  if (options.systemPromptAppend) {
    systemPrompt = `${systemPrompt}\n\n${options.systemPromptAppend}`;
  }

  // Determine allowed tools
  const allowedTools = options.allowedToolsOverride ?? roleConfig.allowedTools;

  // Create filtered tool registry if provided
  const filteredRegistry = options.toolRegistry
    ? filterToolRegistry(options.toolRegistry, allowedTools, roleConfig.disallowedTools)
    : undefined;

  // Create the underlying agent
  const agentOptions: Parameters<typeof createAgent>[0] = {
    config: {
      id,
      name: `${roleConfig.name} (${id})`,
      sessionId: options.sessionId,
      llm: {
        ...options.llm,
        // Use preferred model if specified and no override
        model: roleConfig.preferredModel ?? options.llm.model,
      },
      systemPrompt,
      tools: [], // Tools are provided via registry
      maxTurns: 20,
      maxRetries: 3,
      planningEnabled: options.role === "main", // Only main agent uses planning
      selfCorrectionEnabled: true,
    },
  };

  // Only add toolRegistry if it exists
  if (filteredRegistry) {
    agentOptions.toolRegistry = filteredRegistry;
  }

  const agent = createAgent(agentOptions);

  // Create stats tracker
  const stats: RoleAgentStats = {
    tasksCompleted: 0,
    tasksFailed: 0,
    totalDurationMs: 0,
    avgDurationMs: 0,
    lastActiveAt: null,
  };

  // Create role agent wrapper
  const roleAgent: RoleAgent = {
    agent,
    id,
    role: options.role,
    roleConfig,
    busy: false,
    currentTaskId: null,
    stats,
    metadata: options.metadata ?? {},

    markBusy(taskId: string): void {
      this.busy = true;
      this.currentTaskId = taskId;
      this.stats.lastActiveAt = Date.now();
    },

    markAvailable(): void {
      this.busy = false;
      this.currentTaskId = null;
    },

    recordCompletion(durationMs: number): void {
      this.stats.tasksCompleted++;
      this.stats.totalDurationMs += durationMs;
      this.stats.avgDurationMs = this.stats.totalDurationMs / this.stats.tasksCompleted;
      this.markAvailable();
    },

    recordFailure(): void {
      this.stats.tasksFailed++;
      this.markAvailable();
    },
  };

  return roleAgent;
}

/**
 * Create multiple role agents for a specific role
 */
export function createRoleAgents(
  role: AgentRole,
  count: number,
  baseOptions: Omit<RoleAgentOptions, "role">
): RoleAgent[] {
  const agents: RoleAgent[] = [];
  for (let i = 0; i < count; i++) {
    agents.push(
      createRoleAgent({
        ...baseOptions,
        role,
        metadata: {
          ...baseOptions.metadata,
          instanceIndex: i,
        },
      })
    );
  }
  return agents;
}

/**
 * Create a full agent team with all roles
 */
export interface AgentTeamConfig {
  /** LLM configuration */
  llm: LLMProviderConfig;
  /** Session ID */
  sessionId: string;
  /** Tool registry */
  toolRegistry?: ToolRegistry;
  /** Number of agents per role */
  agentsPerRole?: Partial<Record<AgentRole, number>>;
}

export interface AgentTeam {
  /** All agents by role */
  agents: Map<AgentRole, RoleAgent[]>;
  /** Get an available agent for a role */
  getAvailableAgent(role: AgentRole): RoleAgent | null;
  /** Get all available agents for a role */
  getAvailableAgents(role: AgentRole): RoleAgent[];
  /** Get agent by ID */
  getAgentById(id: string): RoleAgent | null;
  /** Get all agents */
  getAllAgents(): RoleAgent[];
  /** Get team statistics */
  getStats(): AgentTeamStats;
}

export interface AgentTeamStats {
  totalAgents: number;
  busyAgents: number;
  availableAgents: number;
  byRole: Record<AgentRole, { total: number; busy: number; available: number }>;
  totalTasksCompleted: number;
  totalTasksFailed: number;
}

/**
 * Default agents per role
 */
const DEFAULT_AGENTS_PER_ROLE: Record<AgentRole, number> = {
  main: 1, // Only one main agent
  coder: 2,
  researcher: 2,
  analyst: 1,
  writer: 1,
};

/**
 * Create a full agent team
 */
export function createAgentTeam(config: AgentTeamConfig): AgentTeam {
  const agentsPerRole = { ...DEFAULT_AGENTS_PER_ROLE, ...config.agentsPerRole };
  const agents = new Map<AgentRole, RoleAgent[]>();

  // Create agents for each role
  for (const role of Object.keys(ROLE_CONFIGS) as AgentRole[]) {
    const count = agentsPerRole[role] ?? 1;
    const baseOpts: Omit<RoleAgentOptions, "role"> = {
      llm: config.llm,
      sessionId: config.sessionId,
    };
    // Only add toolRegistry if defined
    if (config.toolRegistry) {
      baseOpts.toolRegistry = config.toolRegistry;
    }
    const roleAgents = createRoleAgents(role, count, baseOpts);
    agents.set(role, roleAgents);
  }

  return {
    agents,

    getAvailableAgent(role: AgentRole): RoleAgent | null {
      const roleAgents = this.agents.get(role) ?? [];
      return roleAgents.find((a) => !a.busy) ?? null;
    },

    getAvailableAgents(role: AgentRole): RoleAgent[] {
      const roleAgents = this.agents.get(role) ?? [];
      return roleAgents.filter((a) => !a.busy);
    },

    getAgentById(id: string): RoleAgent | null {
      for (const roleAgents of this.agents.values()) {
        const found = roleAgents.find((a) => a.id === id);
        if (found) return found;
      }
      return null;
    },

    getAllAgents(): RoleAgent[] {
      const all: RoleAgent[] = [];
      for (const roleAgents of this.agents.values()) {
        all.push(...roleAgents);
      }
      return all;
    },

    getStats(): AgentTeamStats {
      const allAgents = this.getAllAgents();
      const busyAgents = allAgents.filter((a) => a.busy);
      const byRole: Record<AgentRole, { total: number; busy: number; available: number }> = {
        main: { total: 0, busy: 0, available: 0 },
        coder: { total: 0, busy: 0, available: 0 },
        researcher: { total: 0, busy: 0, available: 0 },
        analyst: { total: 0, busy: 0, available: 0 },
        writer: { total: 0, busy: 0, available: 0 },
      };

      let totalCompleted = 0;
      let totalFailed = 0;

      for (const [role, roleAgents] of this.agents.entries()) {
        byRole[role].total = roleAgents.length;
        byRole[role].busy = roleAgents.filter((a) => a.busy).length;
        byRole[role].available = roleAgents.filter((a) => !a.busy).length;

        for (const agent of roleAgents) {
          totalCompleted += agent.stats.tasksCompleted;
          totalFailed += agent.stats.tasksFailed;
        }
      }

      return {
        totalAgents: allAgents.length,
        busyAgents: busyAgents.length,
        availableAgents: allAgents.length - busyAgents.length,
        byRole,
        totalTasksCompleted: totalCompleted,
        totalTasksFailed: totalFailed,
      };
    },
  };
}

// =============================================================================
// Helper Functions
// =============================================================================

/**
 * Filter tool registry to only include allowed tools
 */
function filterToolRegistry(
  registry: ToolRegistry,
  allowedTools: string[],
  disallowedTools: string[]
): ToolRegistry {
  // Create a wrapper that filters tool access
  // This is a simplified implementation - in production you'd want a proper wrapper
  const filteredRegistry: ToolRegistry = {
    register: registry.register.bind(registry),
    unregister: registry.unregister.bind(registry),
    get: (name: string) => {
      if (disallowedTools.includes(name)) return undefined;
      if (allowedTools.length > 0 && !allowedTools.includes(name)) return undefined;
      return registry.get(name);
    },
    getAll: () => {
      return registry.getAll().filter((tool) => {
        if (disallowedTools.includes(tool.definition.name)) return false;
        if (allowedTools.length > 0 && !allowedTools.includes(tool.definition.name)) return false;
        return true;
      });
    },
    getDefinitions: () => {
      return registry.getDefinitions().filter((def) => {
        if (disallowedTools.includes(def.name)) return false;
        if (allowedTools.length > 0 && !allowedTools.includes(def.name)) return false;
        return true;
      });
    },
    enable: registry.enable.bind(registry),
    disable: registry.disable.bind(registry),
    execute: async (name: string, args: Record<string, unknown>) => {
      if (disallowedTools.includes(name)) {
        return { success: false, error: `Tool "${name}" is not allowed for this role` };
      }
      if (allowedTools.length > 0 && !allowedTools.includes(name)) {
        return { success: false, error: `Tool "${name}" is not in the allowed list for this role` };
      }
      return registry.execute(name, args);
    },
    has: (name: string) => {
      if (disallowedTools.includes(name)) return false;
      if (allowedTools.length > 0 && !allowedTools.includes(name)) return false;
      return registry.has(name);
    },
    count: () => {
      return filteredRegistry.getAll().length;
    },
  };

  return filteredRegistry;
}

/**
 * Get role display name
 */
export function getRoleDisplayName(role: AgentRole): string {
  return ROLE_CONFIGS[role].name;
}

/**
 * Get role description
 */
export function getRoleDescription(role: AgentRole): string {
  return ROLE_CONFIGS[role].description;
}

/**
 * Check if a role can handle a task type
 */
export function roleCanHandleTaskType(role: AgentRole, taskType: string): boolean {
  const config = ROLE_CONFIGS[role];
  return config.taskTypes.includes(taskType as never);
}
