/**
 * Task Dispatcher Tests
 *
 * Tests for task routing and dispatching functionality.
 */

import { beforeEach, describe, expect, test } from "bun:test";
import {
  type RoutingRule,
  type TaskDispatcher,
  createDefaultRoutingRules,
  createTaskDispatcher,
} from "../src/multi-agent/dispatcher.js";
import { type AgentPool, createAgentPool } from "../src/multi-agent/pool.js";
import { type DelegatedTask, createDelegatedTask } from "../src/multi-agent/types.js";

// Mock LLM config for testing
const mockLLMConfig = {
  provider: "openai" as const,
  model: "gpt-4",
  apiKey: "test-key",
  maxTokens: 4096,
  temperature: 0.7,
};

describe("Task Dispatcher", () => {
  let pool: AgentPool;
  let dispatcher: TaskDispatcher;

  beforeEach(() => {
    pool = createAgentPool({
      llm: mockLLMConfig,
      sessionId: "test-session",
      maxConcurrentTasks: 5,
      defaultTimeoutMs: 30000,
    });

    dispatcher = createTaskDispatcher(pool, {
      strategy: "least-busy",
      rules: createDefaultRoutingRules(),
      enableTaskSplitting: true,
      maxSubtasks: 5,
    });
  });

  describe("getRouting", () => {
    test("routes coding tasks to coder role", () => {
      const task = createDelegatedTask("Write a function", "Create a hello world function", {
        type: "code_write",
      });

      const routing = dispatcher.getRouting(task);
      expect(routing.role).toBe("coder");
      expect(routing.confidence).toBeGreaterThan(0);
    });

    test("routes research tasks to researcher role", () => {
      const task = createDelegatedTask("Research TypeScript features", "Find info about generics", {
        type: "research",
      });

      const routing = dispatcher.getRouting(task);
      expect(routing.role).toBe("researcher");
    });

    test("routes analysis tasks to analyst role", () => {
      const task = createDelegatedTask("Analyze data patterns", "Find trends in user behavior", {
        type: "analysis",
      });

      const routing = dispatcher.getRouting(task);
      expect(routing.role).toBe("analyst");
    });

    test("routes documentation tasks to writer role", () => {
      const task = createDelegatedTask("Write API documentation", "Document the REST endpoints", {
        type: "documentation",
      });

      const routing = dispatcher.getRouting(task);
      expect(routing.role).toBe("writer");
    });

    test("provides alternative roles", () => {
      const task = createDelegatedTask("Write code", "Implementation task", { type: "code_write" });

      const routing = dispatcher.getRouting(task);
      expect(routing.alternatives.length).toBeGreaterThan(0);
      expect(routing.alternatives).toContain("main"); // Main is always a fallback
    });

    test("matches custom routing rules", () => {
      // Add a custom rule
      dispatcher.addRule({
        name: "test-rule",
        priority: 200, // High priority
        condition: { type: "keyword", keywords: ["special"] },
        target: "analyst",
      });

      const task = createDelegatedTask("Special task", "This is a special request", {
        type: "generic",
      });

      const routing = dispatcher.getRouting(task);
      expect(routing.role).toBe("analyst");
      expect(routing.matchedRule).toBe("test-rule");
      expect(routing.confidence).toBe(1.0);
    });
  });

  describe("addRule / removeRule", () => {
    test("adds new routing rule", () => {
      const rule: RoutingRule = {
        name: "custom-rule",
        priority: 100,
        condition: { type: "task-type", taskType: "generic" },
        target: "main",
      };

      dispatcher.addRule(rule);

      const task = createDelegatedTask("Generic task", "Instructions", { type: "generic" });
      const routing = dispatcher.getRouting(task);
      expect(routing.matchedRule).toBe("custom-rule");
    });

    test("replaces rule with same name", () => {
      dispatcher.addRule({
        name: "same-name",
        priority: 50,
        condition: { type: "keyword", keywords: ["test"] },
        target: "coder",
      });

      dispatcher.addRule({
        name: "same-name",
        priority: 50,
        condition: { type: "keyword", keywords: ["test"] },
        target: "researcher",
      });

      const task = createDelegatedTask("Test task", "Test instructions");
      const routing = dispatcher.getRouting(task);
      expect(routing.role).toBe("researcher");
    });

    test("removes rule by name", () => {
      dispatcher.addRule({
        name: "removable-rule",
        priority: 200,
        condition: { type: "keyword", keywords: ["removable"] },
        target: "writer",
      });

      const removed = dispatcher.removeRule("removable-rule");
      expect(removed).toBe(true);

      const task = createDelegatedTask("Removable task", "Test");
      const routing = dispatcher.getRouting(task);
      expect(routing.matchedRule).not.toBe("removable-rule");
    });

    test("returns false when removing non-existent rule", () => {
      const removed = dispatcher.removeRule("non-existent");
      expect(removed).toBe(false);
    });
  });

  describe("routing conditions", () => {
    test("matches task-type condition", () => {
      dispatcher.addRule({
        name: "task-type-rule",
        priority: 100,
        condition: { type: "task-type", taskType: "code_debug" },
        target: "coder",
      });

      const task = createDelegatedTask("Debug issue", "Fix the bug", { type: "code_debug" });
      const routing = dispatcher.getRouting(task);
      expect(routing.matchedRule).toBe("task-type-rule");
    });

    test("matches keyword condition in description", () => {
      dispatcher.addRule({
        name: "keyword-rule",
        priority: 100,
        condition: { type: "keyword", keywords: ["urgent", "critical"] },
        target: "main",
      });

      const task = createDelegatedTask("Urgent fix needed", "Please fix ASAP");
      const routing = dispatcher.getRouting(task);
      expect(routing.matchedRule).toBe("keyword-rule");
    });

    test("matches keyword condition in instructions", () => {
      dispatcher.addRule({
        name: "keyword-in-instructions",
        priority: 100,
        condition: { type: "keyword", keywords: ["security"] },
        target: "analyst",
      });

      const task = createDelegatedTask("Review code", "Check for security vulnerabilities");
      const routing = dispatcher.getRouting(task);
      expect(routing.matchedRule).toBe("keyword-in-instructions");
    });

    test("matches pattern condition", () => {
      dispatcher.addRule({
        name: "pattern-rule",
        priority: 100,
        condition: { type: "pattern", pattern: /API-\d+/i },
        target: "coder",
      });

      const task = createDelegatedTask("Fix API-123 bug", "Resolve the issue");
      const routing = dispatcher.getRouting(task);
      expect(routing.matchedRule).toBe("pattern-rule");
    });

    test("matches priority condition", () => {
      dispatcher.addRule({
        name: "high-priority-rule",
        priority: 100,
        condition: { type: "priority", minPriority: "high" },
        target: "main",
      });

      const task = createDelegatedTask("Important task", "Do this", { priority: "critical" });
      const routing = dispatcher.getRouting(task);
      expect(routing.matchedRule).toBe("high-priority-rule");

      const lowTask = createDelegatedTask("Low priority", "Eventually", { priority: "low" });
      const lowRouting = dispatcher.getRouting(lowTask);
      expect(lowRouting.matchedRule).not.toBe("high-priority-rule");
    });

    test("matches custom function condition", () => {
      dispatcher.addRule({
        name: "custom-fn-rule",
        priority: 100,
        condition: {
          type: "custom",
          fn: (task: DelegatedTask) => task.metadata.special === true,
        },
        target: "analyst",
      });

      const task = createDelegatedTask("Special task", "Instructions", {
        metadata: { special: true },
      });
      const routing = dispatcher.getRouting(task);
      expect(routing.matchedRule).toBe("custom-fn-rule");
    });
  });

  describe("splitTask", () => {
    test("splits task with numbered list", async () => {
      const task = createDelegatedTask(
        "Multi-step task",
        `Please do the following:
1. Write the function
2. Add tests
3. Update documentation`
      );

      const subtasks = await dispatcher.splitTask(task);
      expect(subtasks.length).toBe(3);
      expect(subtasks[0].instructions).toContain("Write the function");
      expect(subtasks[1].instructions).toContain("Add tests");
      expect(subtasks[2].instructions).toContain("Update documentation");
    });

    test("splits task with bullet list", async () => {
      const task = createDelegatedTask(
        "Multi-step task",
        `Tasks:
- Implement feature
- Test the feature
- Deploy to staging`
      );

      const subtasks = await dispatcher.splitTask(task);
      expect(subtasks.length).toBe(3);
    });

    test("does not split simple task", async () => {
      const task = createDelegatedTask("Simple task", "Just do this one thing");

      const subtasks = await dispatcher.splitTask(task);
      expect(subtasks.length).toBe(1);
      expect(subtasks[0]).toBe(task);
    });

    test("sets parent ID for subtasks", async () => {
      const task = createDelegatedTask(
        "Parent task",
        `1. First step
2. Second step`
      );

      const subtasks = await dispatcher.splitTask(task);
      for (const subtask of subtasks) {
        expect(subtask.parentId).toBe(task.id);
      }
    });

    test("respects maxSubtasks limit", async () => {
      // Create dispatcher with maxSubtasks = 2
      const limitedDispatcher = createTaskDispatcher(pool, {
        enableTaskSplitting: true,
        maxSubtasks: 2,
      });

      const task = createDelegatedTask(
        "Many steps",
        `1. Step 1
2. Step 2
3. Step 3
4. Step 4
5. Step 5`
      );

      const subtasks = await limitedDispatcher.splitTask(task);
      expect(subtasks.length).toBeLessThanOrEqual(2);
    });

    test("returns original task when splitting disabled", async () => {
      const noSplitDispatcher = createTaskDispatcher(pool, {
        enableTaskSplitting: false,
      });

      const task = createDelegatedTask(
        "Multi-step",
        `1. Step 1
2. Step 2`
      );

      const subtasks = await noSplitDispatcher.splitTask(task);
      expect(subtasks.length).toBe(1);
      expect(subtasks[0]).toBe(task);
    });
  });

  describe("getStats", () => {
    test("returns initial empty stats", () => {
      const stats = dispatcher.getStats();
      expect(stats.totalDispatched).toBe(0);
      expect(stats.splitTasks).toBe(0);
    });

    test("getAgentSelector returns a function", () => {
      const selector = dispatcher.getAgentSelector();
      expect(typeof selector).toBe("function");
    });
  });

  describe("createDefaultRoutingRules", () => {
    test("returns array of rules", () => {
      const rules = createDefaultRoutingRules();
      expect(Array.isArray(rules)).toBe(true);
      expect(rules.length).toBeGreaterThan(0);
    });

    test("each rule has required properties", () => {
      const rules = createDefaultRoutingRules();
      for (const rule of rules) {
        expect(rule.name).toBeTruthy();
        expect(typeof rule.priority).toBe("number");
        expect(rule.condition).toBeDefined();
        expect(rule.target).toBeTruthy();
      }
    });

    test("includes security analysis rule", () => {
      const rules = createDefaultRoutingRules();
      const securityRule = rules.find((r) => r.name === "security-analysis");
      expect(securityRule).toBeDefined();
      expect(securityRule?.target).toBe("analyst");
    });
  });
});
