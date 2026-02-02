/**
 * Approval System Tests
 *
 * Tests for the action approval system.
 */

import { beforeEach, describe, expect, test } from "bun:test";
import {
  type ApprovalHandler,
  type ApprovalService,
  type RiskRule,
  createApprovalService,
  withApproval,
} from "../src/approval.js";

describe("ApprovalService", () => {
  let service: ApprovalService;

  beforeEach(() => {
    service = createApprovalService();
  });

  describe("risk assessment", () => {
    test("detects destructive shell commands", () => {
      const assessment = service.assessRisk("shell", { command: "rm -rf /home/user" });
      expect(assessment.level).toBe("critical");
      expect(assessment.ruleId).toBe("shell-destructive");
    });

    test("detects sudo commands", () => {
      const assessment = service.assessRisk("shell", { command: "sudo apt update" });
      expect(assessment.level).toBe("high");
      expect(assessment.ruleId).toBe("shell-sudo");
    });

    test("detects system path operations", () => {
      const assessment = service.assessRisk("write_file", { path: "/etc/passwd" });
      expect(assessment.level).toBe("critical");
      expect(assessment.ruleId).toBe("file-system-root");
    });

    test("detects Windows system paths", () => {
      const assessment = service.assessRisk("write_file", {
        path: "C:\\Windows\\System32\\test.txt",
      });
      expect(assessment.level).toBe("critical");
    });

    test("detects file overwrite", () => {
      const assessment = service.assessRisk("write_file", {
        path: "/tmp/file.txt",
        overwrite: true,
      });
      expect(assessment.level).toBe("medium");
      expect(assessment.ruleId).toBe("file-overwrite");
    });

    test("detects code execution", () => {
      const assessment = service.assessRisk("execute_code", { code: "console.log('hi')" });
      expect(assessment.level).toBe("high");
      expect(assessment.ruleId).toBe("code-execution");
    });

    test("returns none for safe operations", () => {
      const assessment = service.assessRisk("read_file", { path: "/home/user/doc.txt" });
      expect(assessment.level).toBe("none");
    });

    test("detects external network requests", () => {
      const assessment = service.assessRisk("http_request", {
        url: "https://api.example.com",
      });
      expect(assessment.level).toBe("low");
    });

    test("allows localhost network requests", () => {
      const assessment = service.assessRisk("http_request", {
        url: "http://localhost:3000/api",
      });
      expect(assessment.level).toBe("none");
    });
  });

  describe("approval threshold", () => {
    test("default threshold is high", () => {
      expect(service.getApprovalThreshold()).toBe("high");
    });

    test("can change threshold", () => {
      service.setApprovalThreshold("medium");
      expect(service.getApprovalThreshold()).toBe("medium");
    });

    test("requiresApproval respects threshold", () => {
      service.setApprovalThreshold("high");

      // Medium risk should not require approval when threshold is high
      const mediumRisk = service.requiresApproval("write_file", {
        path: "/tmp/test.txt",
        overwrite: true,
      });
      expect(mediumRisk).toBe(false);

      // High risk (sudo) should require approval
      const highRisk = service.requiresApproval("shell", { command: "sudo rm file" });
      expect(highRisk).toBe(true);
    });

    test("isAutoApproved for levels below threshold", () => {
      service.setApprovalThreshold("high");

      expect(service.isAutoApproved("none")).toBe(true);
      expect(service.isAutoApproved("low")).toBe(true);
      expect(service.isAutoApproved("medium")).toBe(true);
      expect(service.isAutoApproved("high")).toBe(false);
      expect(service.isAutoApproved("critical")).toBe(false);
    });
  });

  describe("custom rules", () => {
    test("adds custom risk rule", () => {
      const customRule: RiskRule = {
        id: "custom-test",
        description: "Test custom rule",
        tools: ["test_tool"],
        assess: (_tool, args) => {
          if (args.dangerous === true) {
            return {
              level: "critical",
              reason: "Custom dangerous flag detected",
              ruleId: "custom-test",
            };
          }
          return null;
        },
      };

      service.addRule(customRule);

      const assessment = service.assessRisk("test_tool", { dangerous: true });
      expect(assessment.level).toBe("critical");
      expect(assessment.ruleId).toBe("custom-test");
    });

    test("removes custom rule", () => {
      const customRule: RiskRule = {
        id: "removable-rule",
        description: "Rule to remove",
        tools: ["test_tool"],
        assess: () => ({ level: "high", reason: "test", ruleId: "removable-rule" }),
      };

      service.addRule(customRule);
      expect(service.assessRisk("test_tool", {}).level).toBe("high");

      const removed = service.removeRule("removable-rule");
      expect(removed).toBe(true);

      expect(service.assessRisk("test_tool", {}).level).toBe("none");
    });

    test("remove returns false for non-existent rule", () => {
      const removed = service.removeRule("non-existent-rule");
      expect(removed).toBe(false);
    });
  });

  describe("approval handler", () => {
    test("calls handler for approval requests", async () => {
      let capturedToolName = "";

      const handler: ApprovalHandler = async (request) => {
        capturedToolName = request.toolName;
        return {
          requestId: request.id,
          decision: "approved",
          timestamp: Date.now(),
        };
      };

      service.setHandler(handler);

      const assessment = { level: "high" as const, reason: "test", ruleId: "test" };
      const response = await service.requestApproval("shell", { command: "test" }, assessment);

      expect(capturedToolName).toBe("shell");
      expect(response.decision).toBe("approved");
    });

    test("auto-approves when below threshold without handler", async () => {
      // No handler set, and threshold is high
      const assessment = { level: "medium" as const, reason: "test", ruleId: "test" };

      const response = await service.requestApproval("write_file", { path: "/tmp/t" }, assessment);

      // Should auto-approve since medium < high threshold
      expect(response.decision).toBe("approved");
    });

    test("denies when above threshold without handler", async () => {
      // No handler set, and risk is high (equals threshold)
      const assessment = { level: "high" as const, reason: "test", ruleId: "test" };

      const response = await service.requestApproval("shell", { command: "sudo test" }, assessment);

      expect(response.decision).toBe("denied");
    });

    test("handles denied decision", async () => {
      const handler: ApprovalHandler = async (request) => ({
        requestId: request.id,
        decision: "denied",
        comment: "Too dangerous",
        timestamp: Date.now(),
      });

      service.setHandler(handler);

      const assessment = { level: "critical" as const, reason: "test", ruleId: "test" };
      const response = await service.requestApproval("shell", { command: "rm -rf /" }, assessment);

      expect(response.decision).toBe("denied");
      expect(response.comment).toBe("Too dangerous");
    });

    test("handles modified decision", async () => {
      const handler: ApprovalHandler = async (request) => ({
        requestId: request.id,
        decision: "modified",
        modifiedArguments: { command: "rm file.txt" }, // Safer version
        timestamp: Date.now(),
      });

      service.setHandler(handler);

      const assessment = { level: "high" as const, reason: "test", ruleId: "test" };
      const response = await service.requestApproval("shell", { command: "rm -rf ." }, assessment);

      expect(response.decision).toBe("modified");
      expect(response.modifiedArguments?.command).toBe("rm file.txt");
    });
  });
});

describe("withApproval wrapper", () => {
  test("executes directly for safe operations", async () => {
    const service = createApprovalService();
    let executedName = "";
    let executedArgs: Record<string, unknown> = {};

    const execute = async (name: string, args: Record<string, unknown>) => {
      executedName = name;
      executedArgs = args;
      return { success: true, output: args };
    };

    const wrapped = withApproval(service, execute);
    await wrapped("read_file", { path: "/home/user/file.txt" });

    expect(executedName).toBe("read_file");
    expect(executedArgs.path).toBe("/home/user/file.txt");
  });

  test("requests approval for risky operations", async () => {
    const service = createApprovalService();
    let approvalRequested = false;

    service.setHandler(async (request) => {
      approvalRequested = true;
      return {
        requestId: request.id,
        decision: "approved",
        timestamp: Date.now(),
      };
    });

    const execute = async () => ({ success: true, output: "deleted" });
    const wrapped = withApproval(service, execute);

    // Critical risk (rm -rf) should trigger approval
    await wrapped("shell", { command: "rm -rf /tmp/test" });
    expect(approvalRequested).toBe(true);
  });

  test("blocks execution when denied", async () => {
    const service = createApprovalService();
    let executed = false;

    service.setHandler(async (request) => ({
      requestId: request.id,
      decision: "denied",
      timestamp: Date.now(),
    }));

    const execute = async () => {
      executed = true;
      return { success: true, output: "ran" };
    };

    const wrapped = withApproval(service, execute);
    const result = await wrapped("shell", { command: "rm -rf /" });

    expect(executed).toBe(false);
    expect(result.success).toBe(false);
  });

  test("uses modified arguments when approved with changes", async () => {
    const service = createApprovalService();
    let receivedCommand = "";

    service.setHandler(async (request) => ({
      requestId: request.id,
      decision: "modified",
      modifiedArguments: { command: "ls -la" },
      timestamp: Date.now(),
    }));

    const execute = async (_name: string, args: Record<string, unknown>) => {
      receivedCommand = String(args.command ?? "");
      return { success: true, output: "listed" };
    };

    const wrapped = withApproval(service, execute);
    await wrapped("shell", { command: "rm -rf /" });

    expect(receivedCommand).toBe("ls -la");
  });
});
