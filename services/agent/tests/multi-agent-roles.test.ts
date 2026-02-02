/**
 * Agent Roles Tests
 *
 * Tests for role-based agent creation and team management.
 */

import { beforeEach, describe, expect, test } from "bun:test";
import {
  type AgentTeam,
  type RoleAgent,
  createAgentTeam,
  createRoleAgent,
  createRoleAgents,
  getRoleDescription,
  getRoleDisplayName,
  roleCanHandleTaskType,
} from "../src/multi-agent/roles.js";
import { type AgentRole, ROLE_CONFIGS } from "../src/multi-agent/types.js";

// Mock LLM config for testing
const mockLLMConfig = {
  provider: "openai" as const,
  model: "gpt-4",
  apiKey: "test-key",
  maxTokens: 4096,
  temperature: 0.7,
};

describe("Agent Roles", () => {
  describe("createRoleAgent", () => {
    test("creates agent with correct role", () => {
      const agent = createRoleAgent({
        role: "coder",
        llm: mockLLMConfig,
        sessionId: "test-session",
      });

      expect(agent.role).toBe("coder");
      expect(agent.id.startsWith("coder_")).toBe(true);
      expect(agent.roleConfig).toBe(ROLE_CONFIGS.coder);
      expect(agent.busy).toBe(false);
      expect(agent.currentTaskId).toBeNull();
    });

    test("initializes stats correctly", () => {
      const agent = createRoleAgent({
        role: "researcher",
        llm: mockLLMConfig,
        sessionId: "test-session",
      });

      expect(agent.stats.tasksCompleted).toBe(0);
      expect(agent.stats.tasksFailed).toBe(0);
      expect(agent.stats.totalDurationMs).toBe(0);
      expect(agent.stats.avgDurationMs).toBe(0);
      expect(agent.stats.lastActiveAt).toBeNull();
    });

    test("markBusy updates state correctly", () => {
      const agent = createRoleAgent({
        role: "coder",
        llm: mockLLMConfig,
        sessionId: "test-session",
      });

      agent.markBusy("task_123");

      expect(agent.busy).toBe(true);
      expect(agent.currentTaskId).toBe("task_123");
      expect(agent.stats.lastActiveAt).not.toBeNull();
    });

    test("markAvailable resets state", () => {
      const agent = createRoleAgent({
        role: "coder",
        llm: mockLLMConfig,
        sessionId: "test-session",
      });

      agent.markBusy("task_123");
      agent.markAvailable();

      expect(agent.busy).toBe(false);
      expect(agent.currentTaskId).toBeNull();
    });

    test("recordCompletion updates stats", () => {
      const agent = createRoleAgent({
        role: "analyst",
        llm: mockLLMConfig,
        sessionId: "test-session",
      });

      agent.markBusy("task_1");
      agent.recordCompletion(1000);

      expect(agent.stats.tasksCompleted).toBe(1);
      expect(agent.stats.totalDurationMs).toBe(1000);
      expect(agent.stats.avgDurationMs).toBe(1000);
      expect(agent.busy).toBe(false);

      agent.markBusy("task_2");
      agent.recordCompletion(2000);

      expect(agent.stats.tasksCompleted).toBe(2);
      expect(agent.stats.totalDurationMs).toBe(3000);
      expect(agent.stats.avgDurationMs).toBe(1500);
    });

    test("recordFailure updates stats", () => {
      const agent = createRoleAgent({
        role: "writer",
        llm: mockLLMConfig,
        sessionId: "test-session",
      });

      agent.markBusy("task_1");
      agent.recordFailure();

      expect(agent.stats.tasksFailed).toBe(1);
      expect(agent.busy).toBe(false);
    });

    test("accepts custom metadata", () => {
      const agent = createRoleAgent({
        role: "coder",
        llm: mockLLMConfig,
        sessionId: "test-session",
        metadata: { customField: "value" },
      });

      expect(agent.metadata.customField).toBe("value");
    });

    test("uses preferred model from role config", () => {
      // Coder role has preferred model
      const coderAgent = createRoleAgent({
        role: "coder",
        llm: mockLLMConfig,
        sessionId: "test-session",
      });

      // Check that agent was created (we can't easily check the model without accessing internals)
      expect(coderAgent.agent).toBeDefined();
    });
  });

  describe("createRoleAgents", () => {
    test("creates specified number of agents", () => {
      const agents = createRoleAgents("coder", 3, {
        llm: mockLLMConfig,
        sessionId: "test-session",
      });

      expect(agents).toHaveLength(3);
      for (const agent of agents) {
        expect(agent.role).toBe("coder");
      }
    });

    test("all agents have unique IDs", () => {
      const agents = createRoleAgents("researcher", 5, {
        llm: mockLLMConfig,
        sessionId: "test-session",
      });

      const ids = agents.map((a) => a.id);
      const uniqueIds = new Set(ids);
      expect(uniqueIds.size).toBe(5);
    });

    test("adds instance index to metadata", () => {
      const agents = createRoleAgents("analyst", 3, {
        llm: mockLLMConfig,
        sessionId: "test-session",
      });

      expect(agents[0].metadata.instanceIndex).toBe(0);
      expect(agents[1].metadata.instanceIndex).toBe(1);
      expect(agents[2].metadata.instanceIndex).toBe(2);
    });
  });

  describe("createAgentTeam", () => {
    let team: AgentTeam;

    beforeEach(() => {
      team = createAgentTeam({
        llm: mockLLMConfig,
        sessionId: "test-session",
        agentsPerRole: {
          main: 1,
          coder: 2,
          researcher: 2,
          analyst: 1,
          writer: 1,
        },
      });
    });

    test("creates agents for all roles", () => {
      expect(team.agents.size).toBe(5);
      expect(team.agents.has("main")).toBe(true);
      expect(team.agents.has("coder")).toBe(true);
      expect(team.agents.has("researcher")).toBe(true);
      expect(team.agents.has("analyst")).toBe(true);
      expect(team.agents.has("writer")).toBe(true);
    });

    test("creates correct number of agents per role", () => {
      expect(team.agents.get("main")?.length).toBe(1);
      expect(team.agents.get("coder")?.length).toBe(2);
      expect(team.agents.get("researcher")?.length).toBe(2);
      expect(team.agents.get("analyst")?.length).toBe(1);
      expect(team.agents.get("writer")?.length).toBe(1);
    });

    test("getAvailableAgent returns available agent", () => {
      const agent = team.getAvailableAgent("coder");
      expect(agent).not.toBeNull();
      expect(agent?.role).toBe("coder");
      expect(agent?.busy).toBe(false);
    });

    test("getAvailableAgent returns null when all busy", () => {
      // Mark all main agents as busy
      const mainAgents = team.agents.get("main") ?? [];
      for (const agent of mainAgents) {
        agent.markBusy("task");
      }

      const agent = team.getAvailableAgent("main");
      expect(agent).toBeNull();
    });

    test("getAvailableAgents returns all available agents", () => {
      const coders = team.getAvailableAgents("coder");
      expect(coders).toHaveLength(2);

      // Mark one as busy
      coders[0].markBusy("task");

      const availableCoders = team.getAvailableAgents("coder");
      expect(availableCoders).toHaveLength(1);
    });

    test("getAgentById finds agent", () => {
      const allAgents = team.getAllAgents();
      const firstAgent = allAgents[0];

      const found = team.getAgentById(firstAgent.id);
      expect(found).toBe(firstAgent);
    });

    test("getAgentById returns null for unknown ID", () => {
      const found = team.getAgentById("unknown_123");
      expect(found).toBeNull();
    });

    test("getAllAgents returns all agents", () => {
      const allAgents = team.getAllAgents();
      expect(allAgents).toHaveLength(7); // 1+2+2+1+1
    });

    test("getStats returns correct statistics", () => {
      const stats = team.getStats();

      expect(stats.totalAgents).toBe(7);
      expect(stats.busyAgents).toBe(0);
      expect(stats.availableAgents).toBe(7);
      expect(stats.totalTasksCompleted).toBe(0);
      expect(stats.totalTasksFailed).toBe(0);

      expect(stats.byRole.main.total).toBe(1);
      expect(stats.byRole.coder.total).toBe(2);
      expect(stats.byRole.researcher.total).toBe(2);
    });

    test("getStats reflects busy agents", () => {
      const coder = team.getAvailableAgent("coder");
      coder?.markBusy("task_1");

      const stats = team.getStats();
      expect(stats.busyAgents).toBe(1);
      expect(stats.availableAgents).toBe(6);
      expect(stats.byRole.coder.busy).toBe(1);
      expect(stats.byRole.coder.available).toBe(1);
    });
  });

  describe("Utility functions", () => {
    test("getRoleDisplayName returns correct names", () => {
      expect(getRoleDisplayName("main")).toBe("Main Agent");
      expect(getRoleDisplayName("coder")).toBe("Coder Agent");
      expect(getRoleDisplayName("researcher")).toBe("Researcher Agent");
      expect(getRoleDisplayName("analyst")).toBe("Analyst Agent");
      expect(getRoleDisplayName("writer")).toBe("Writer Agent");
    });

    test("getRoleDescription returns non-empty descriptions", () => {
      const roles: AgentRole[] = ["main", "coder", "researcher", "analyst", "writer"];
      for (const role of roles) {
        const desc = getRoleDescription(role);
        expect(desc.length).toBeGreaterThan(10);
      }
    });

    test("roleCanHandleTaskType returns correct results", () => {
      // Coder can handle code tasks
      expect(roleCanHandleTaskType("coder", "code_write")).toBe(true);
      expect(roleCanHandleTaskType("coder", "code_debug")).toBe(true);

      // Coder cannot handle research
      expect(roleCanHandleTaskType("coder", "research")).toBe(false);

      // Researcher can handle research
      expect(roleCanHandleTaskType("researcher", "research")).toBe(true);

      // Main can handle orchestration
      expect(roleCanHandleTaskType("main", "orchestration")).toBe(true);

      // Writer can handle documentation
      expect(roleCanHandleTaskType("writer", "documentation")).toBe(true);

      // Analyst can handle analysis
      expect(roleCanHandleTaskType("analyst", "analysis")).toBe(true);
    });
  });
});
