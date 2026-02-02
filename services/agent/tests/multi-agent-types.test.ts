/**
 * Multi-Agent Types Tests
 *
 * Tests for multi-agent types, schemas, and utility functions.
 */

import { describe, expect, test } from "bun:test";
import {
  // Schemas
  AgentRoleSchema,
  DelegatedTaskSchema,
  // Constants
  ROLE_CONFIGS,
  TaskArtifactSchema,
  TaskPrioritySchema,
  TaskResultSchema,
  TaskStatusSchema,
  TaskTypeSchema,
  calculateTaskPriority,
  createAgentInstanceId,
  createDelegatedTask,
  // Utility functions
  createTaskId,
  getRoleForTaskType,
  inferTaskType,
} from "../src/multi-agent/types.js";

describe("Multi-Agent Types", () => {
  describe("Schemas", () => {
    test("AgentRoleSchema validates valid roles", () => {
      expect(AgentRoleSchema.safeParse("main").success).toBe(true);
      expect(AgentRoleSchema.safeParse("coder").success).toBe(true);
      expect(AgentRoleSchema.safeParse("researcher").success).toBe(true);
      expect(AgentRoleSchema.safeParse("analyst").success).toBe(true);
      expect(AgentRoleSchema.safeParse("writer").success).toBe(true);
    });

    test("AgentRoleSchema rejects invalid roles", () => {
      expect(AgentRoleSchema.safeParse("invalid").success).toBe(false);
      expect(AgentRoleSchema.safeParse("").success).toBe(false);
      expect(AgentRoleSchema.safeParse(123).success).toBe(false);
    });

    test("TaskTypeSchema validates valid task types", () => {
      expect(TaskTypeSchema.safeParse("code_write").success).toBe(true);
      expect(TaskTypeSchema.safeParse("research").success).toBe(true);
      expect(TaskTypeSchema.safeParse("analysis").success).toBe(true);
      expect(TaskTypeSchema.safeParse("documentation").success).toBe(true);
      expect(TaskTypeSchema.safeParse("generic").success).toBe(true);
    });

    test("TaskTypeSchema rejects invalid types", () => {
      expect(TaskTypeSchema.safeParse("unknown").success).toBe(false);
      expect(TaskTypeSchema.safeParse("").success).toBe(false);
    });

    test("TaskPrioritySchema validates priorities", () => {
      expect(TaskPrioritySchema.safeParse("low").success).toBe(true);
      expect(TaskPrioritySchema.safeParse("normal").success).toBe(true);
      expect(TaskPrioritySchema.safeParse("high").success).toBe(true);
      expect(TaskPrioritySchema.safeParse("critical").success).toBe(true);
    });

    test("TaskStatusSchema validates statuses", () => {
      expect(TaskStatusSchema.safeParse("pending").success).toBe(true);
      expect(TaskStatusSchema.safeParse("running").success).toBe(true);
      expect(TaskStatusSchema.safeParse("completed").success).toBe(true);
      expect(TaskStatusSchema.safeParse("failed").success).toBe(true);
    });

    test("TaskArtifactSchema validates artifact", () => {
      const artifact = {
        type: "code",
        name: "test.ts",
        content: "console.log('hello')",
        mimeType: "text/typescript",
      };
      expect(TaskArtifactSchema.safeParse(artifact).success).toBe(true);
    });

    test("TaskResultSchema validates result", () => {
      const result = {
        success: true,
        output: "Task completed",
        tokenUsage: { promptTokens: 100, completionTokens: 50, totalTokens: 150 },
        durationMs: 1000,
        agentId: "coder_123",
        artifacts: [],
      };
      expect(TaskResultSchema.safeParse(result).success).toBe(true);
    });

    test("DelegatedTaskSchema validates task", () => {
      const task = {
        id: "task_123",
        type: "code_write",
        priority: "normal",
        description: "Write a function",
        instructions: "Create a hello world function",
        input: {},
        dependsOn: [],
        status: "pending",
        createdAt: Date.now(),
        retryCount: 0,
        maxRetries: 3,
        timeoutMs: 120000,
        metadata: {},
      };
      expect(DelegatedTaskSchema.safeParse(task).success).toBe(true);
    });
  });

  describe("ROLE_CONFIGS", () => {
    test("has all five roles defined", () => {
      expect(Object.keys(ROLE_CONFIGS)).toHaveLength(5);
      expect(ROLE_CONFIGS.main).toBeDefined();
      expect(ROLE_CONFIGS.coder).toBeDefined();
      expect(ROLE_CONFIGS.researcher).toBeDefined();
      expect(ROLE_CONFIGS.analyst).toBeDefined();
      expect(ROLE_CONFIGS.writer).toBeDefined();
    });

    test("each role has required properties", () => {
      for (const [role, config] of Object.entries(ROLE_CONFIGS)) {
        expect(config.role).toBe(role as keyof typeof ROLE_CONFIGS);
        expect(config.name).toBeTruthy();
        expect(config.description).toBeTruthy();
        expect(config.systemPrompt).toBeTruthy();
        expect(Array.isArray(config.allowedTools)).toBe(true);
        expect(Array.isArray(config.disallowedTools)).toBe(true);
        expect(typeof config.maxConcurrentTasks).toBe("number");
        expect(Array.isArray(config.taskTypes)).toBe(true);
      }
    });

    test("coder role has file and shell tools", () => {
      expect(ROLE_CONFIGS.coder.allowedTools).toContain("read_file");
      expect(ROLE_CONFIGS.coder.allowedTools).toContain("write_file");
      expect(ROLE_CONFIGS.coder.allowedTools).toContain("shell");
    });

    test("researcher role has web tools but not shell", () => {
      expect(ROLE_CONFIGS.researcher.allowedTools).toContain("web_search");
      expect(ROLE_CONFIGS.researcher.allowedTools).toContain("browser_fetch");
      expect(ROLE_CONFIGS.researcher.disallowedTools).toContain("shell");
    });
  });

  describe("createTaskId", () => {
    test("generates unique IDs", () => {
      const ids = new Set<string>();
      for (let i = 0; i < 100; i++) {
        ids.add(createTaskId());
      }
      expect(ids.size).toBe(100);
    });

    test("generates IDs with task_ prefix", () => {
      const id = createTaskId();
      expect(id.startsWith("task_")).toBe(true);
    });
  });

  describe("createAgentInstanceId", () => {
    test("generates ID with role prefix", () => {
      const id = createAgentInstanceId("coder");
      expect(id.startsWith("coder_")).toBe(true);
    });

    test("generates unique IDs for same role", () => {
      const id1 = createAgentInstanceId("main");
      const id2 = createAgentInstanceId("main");
      expect(id1).not.toBe(id2);
    });
  });

  describe("getRoleForTaskType", () => {
    test("returns coder for coding tasks", () => {
      expect(getRoleForTaskType("code_write")).toBe("coder");
      expect(getRoleForTaskType("code_debug")).toBe("coder");
      expect(getRoleForTaskType("code_refactor")).toBe("coder");
      expect(getRoleForTaskType("code_review")).toBe("coder");
    });

    test("returns researcher for research tasks", () => {
      expect(getRoleForTaskType("research")).toBe("researcher");
      expect(getRoleForTaskType("fact_check")).toBe("researcher");
    });

    test("returns analyst for analysis tasks", () => {
      expect(getRoleForTaskType("analysis")).toBe("analyst");
      expect(getRoleForTaskType("pattern_recognition")).toBe("analyst");
      expect(getRoleForTaskType("risk_assessment")).toBe("analyst");
    });

    test("returns writer for writing tasks", () => {
      expect(getRoleForTaskType("report")).toBe("writer");
      expect(getRoleForTaskType("content")).toBe("writer");
    });

    test("returns researcher for documentation tasks", () => {
      // Documentation is handled by researcher in the current config
      expect(getRoleForTaskType("documentation")).toBe("researcher");
    });

    test("returns main for orchestration tasks", () => {
      expect(getRoleForTaskType("orchestration")).toBe("main");
      expect(getRoleForTaskType("synthesis")).toBe("main");
    });

    test("returns main for unknown task types", () => {
      expect(getRoleForTaskType("generic")).toBe("main");
    });
  });

  describe("inferTaskType", () => {
    test("detects code writing tasks", () => {
      expect(inferTaskType("Write a function to calculate sum")).toBe("code_write");
      expect(inferTaskType("Create a new component for the app")).toBe("code_write");
      expect(inferTaskType("Implement the user authentication module")).toBe("code_write");
    });

    test("detects debugging tasks", () => {
      expect(inferTaskType("Debug the login error")).toBe("code_debug");
      expect(inferTaskType("Fix the bug in the payment system")).toBe("code_debug");
      expect(inferTaskType("Troubleshoot the connection issue")).toBe("code_debug");
    });

    test("detects refactoring tasks", () => {
      expect(inferTaskType("Refactor the user service code")).toBe("code_refactor");
      // "Optimize" alone doesn't trigger refactor - needs "code" or similar
      expect(inferTaskType("Optimize the function code")).toBe("code_refactor");
    });

    test("detects code review tasks", () => {
      expect(inferTaskType("Review the pull request")).toBe("code_review");
      expect(inferTaskType("Check the code for best practices")).toBe("code_review");
    });

    test("detects research tasks", () => {
      expect(inferTaskType("Search for the best practices")).toBe("research");
      expect(inferTaskType("Research the latest TypeScript features")).toBe("research");
      expect(inferTaskType("Find information about React hooks")).toBe("research");
    });

    test("detects documentation tasks", () => {
      expect(inferTaskType("Write documentation for the API")).toBe("documentation");
      expect(inferTaskType("Create a README file")).toBe("documentation");
    });

    test("detects analysis tasks", () => {
      expect(inferTaskType("Analyze the performance data")).toBe("analysis");
      expect(inferTaskType("Examine the user behavior patterns")).toBe("analysis");
    });

    test("returns generic for unclear descriptions", () => {
      expect(inferTaskType("Do something")).toBe("generic");
      expect(inferTaskType("Hello world")).toBe("generic");
    });
  });

  describe("calculateTaskPriority", () => {
    test("detects critical priority", () => {
      expect(calculateTaskPriority("This is urgent!")).toBe("critical");
      expect(calculateTaskPriority("Critical bug fix needed")).toBe("critical");
      expect(calculateTaskPriority("Emergency deploy ASAP")).toBe("critical");
    });

    test("detects high priority", () => {
      expect(calculateTaskPriority("Important feature request")).toBe("high");
      expect(calculateTaskPriority("Priority task for today")).toBe("high");
    });

    test("detects low priority", () => {
      expect(calculateTaskPriority("Whenever you have time")).toBe("low");
      expect(calculateTaskPriority("Eventually do this cleanup")).toBe("low");
      expect(calculateTaskPriority("Optional improvement")).toBe("low");
    });

    test("returns normal for regular tasks", () => {
      expect(calculateTaskPriority("Add a new feature")).toBe("normal");
      expect(calculateTaskPriority("Update the configuration")).toBe("normal");
    });

    test("respects metadata priority override", () => {
      expect(calculateTaskPriority("Regular task", { priority: "high" })).toBe("high");
      expect(calculateTaskPriority("Regular task", { urgent: true })).toBe("critical");
      expect(calculateTaskPriority("Regular task", { blocking: true })).toBe("critical");
    });
  });

  describe("createDelegatedTask", () => {
    test("creates task with required fields", () => {
      const task = createDelegatedTask("Test task", "Do something");
      expect(task.id).toBeTruthy();
      expect(task.description).toBe("Test task");
      expect(task.instructions).toBe("Do something");
      expect(task.status).toBe("pending");
      expect(task.retryCount).toBe(0);
      expect(task.dependsOn).toEqual([]);
    });

    test("infers task type from description", () => {
      const codingTask = createDelegatedTask("Write a new function", "Create hello world");
      expect(codingTask.type).toBe("code_write");

      const researchTask = createDelegatedTask("Research best practices", "Search for info");
      expect(researchTask.type).toBe("research");
    });

    test("calculates priority from description", () => {
      const urgentTask = createDelegatedTask("Urgent bug fix", "Fix immediately");
      expect(urgentTask.priority).toBe("critical");

      const normalTask = createDelegatedTask("Add feature", "New feature");
      expect(normalTask.priority).toBe("normal");
    });

    test("assigns role based on task type", () => {
      const codingTask = createDelegatedTask("Write code", "Implementation");
      expect(codingTask.assignedRole).toBe("coder");
    });

    test("accepts custom options", () => {
      const task = createDelegatedTask("Custom task", "Instructions", {
        type: "research",
        priority: "high",
        dependsOn: ["task_1"],
        maxRetries: 5,
        timeoutMs: 60000,
        metadata: { custom: true },
      });

      expect(task.type).toBe("research");
      expect(task.priority).toBe("high");
      expect(task.dependsOn).toEqual(["task_1"]);
      expect(task.maxRetries).toBe(5);
      expect(task.timeoutMs).toBe(60000);
      expect(task.metadata.custom).toBe(true);
    });
  });
});
