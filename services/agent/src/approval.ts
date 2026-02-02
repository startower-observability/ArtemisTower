/**
 * Action Approval System
 *
 * Requires user approval for critical/dangerous operations before execution.
 * Integrates with the tool registry to intercept tool calls.
 */

import type { ToolResult } from "@artemis/core";

/**
 * Risk levels for actions
 */
export type RiskLevel = "none" | "low" | "medium" | "high" | "critical";

/**
 * Approval decision
 */
export type ApprovalDecision = "approved" | "denied" | "modified" | "timeout";

/**
 * Action approval request
 */
export interface ApprovalRequest {
  /** Unique request ID */
  id: string;
  /** Timestamp of request */
  timestamp: number;
  /** Tool being called */
  toolName: string;
  /** Tool arguments */
  arguments: Record<string, unknown>;
  /** Assessed risk level */
  riskLevel: RiskLevel;
  /** Why this action needs approval */
  reason: string;
  /** Suggested modifications (if any) */
  suggestions?: Record<string, unknown>;
  /** Timeout in milliseconds */
  timeoutMs: number;
}

/**
 * Approval response from user
 */
export interface ApprovalResponse {
  /** Request ID */
  requestId: string;
  /** Decision */
  decision: ApprovalDecision;
  /** Modified arguments (if decision is "modified") */
  modifiedArguments?: Record<string, unknown>;
  /** User comment */
  comment?: string;
  /** Response timestamp */
  timestamp: number;
}

/**
 * Approval handler function (implemented by UI)
 */
export type ApprovalHandler = (request: ApprovalRequest) => Promise<ApprovalResponse>;

/**
 * Risk assessment rule
 */
export interface RiskRule {
  /** Rule ID */
  id: string;
  /** Description of what this rule checks */
  description: string;
  /** Tools this rule applies to (empty = all) */
  tools: string[];
  /** Function to assess risk */
  assess: (toolName: string, args: Record<string, unknown>) => RiskAssessment | null;
}

/**
 * Risk assessment result
 */
export interface RiskAssessment {
  /** Risk level */
  level: RiskLevel;
  /** Reason for the assessment */
  reason: string;
  /** Rule that triggered this assessment */
  ruleId: string;
}

/**
 * Action approval service
 */
export interface ApprovalService {
  /** Set the approval handler */
  setHandler(handler: ApprovalHandler): void;

  /** Add a risk assessment rule */
  addRule(rule: RiskRule): void;

  /** Remove a risk assessment rule */
  removeRule(ruleId: string): boolean;

  /** Assess risk for a tool call */
  assessRisk(toolName: string, args: Record<string, unknown>): RiskAssessment;

  /** Request approval for an action */
  requestApproval(
    toolName: string,
    args: Record<string, unknown>,
    assessment: RiskAssessment
  ): Promise<ApprovalResponse>;

  /** Check if approval is required for a tool call */
  requiresApproval(toolName: string, args: Record<string, unknown>): boolean;

  /** Get minimum risk level that requires approval */
  getApprovalThreshold(): RiskLevel;

  /** Set minimum risk level that requires approval */
  setApprovalThreshold(level: RiskLevel): void;

  /** Auto-approve low-risk actions */
  isAutoApproved(level: RiskLevel): boolean;
}

// Default risk rules for common dangerous operations
const DEFAULT_RISK_RULES: RiskRule[] = [
  {
    id: "shell-destructive",
    description: "Destructive shell commands (rm, del, format, etc.)",
    tools: ["shell", "execute_command"],
    assess: (_, args) => {
      const command = String(args.command ?? "").toLowerCase();
      const destructive = [
        "rm -rf",
        "rm -r",
        "rmdir",
        "del /s",
        "del /q",
        "format",
        "mkfs",
        "dd if=",
        "shred",
        ":(){:|:&};:", // Fork bomb
        "> /dev/sda",
        "chmod 777",
        "chmod -R 777",
      ];

      for (const pattern of destructive) {
        if (command.includes(pattern)) {
          return {
            level: "critical",
            reason: `Destructive command detected: ${pattern}`,
            ruleId: "shell-destructive",
          };
        }
      }
      return null;
    },
  },
  {
    id: "shell-sudo",
    description: "Commands with elevated privileges",
    tools: ["shell", "execute_command"],
    assess: (_, args) => {
      const command = String(args.command ?? "").toLowerCase();
      if (command.startsWith("sudo ") || command.includes(" sudo ")) {
        return {
          level: "high",
          reason: "Command requires elevated privileges (sudo)",
          ruleId: "shell-sudo",
        };
      }
      return null;
    },
  },
  {
    id: "file-system-root",
    description: "Operations in system directories",
    tools: ["write_file", "delete_file", "shell"],
    assess: (_, args) => {
      const path = String(args.path ?? args.command ?? "");
      const systemPaths = [
        "/etc/",
        "/usr/",
        "/bin/",
        "/sbin/",
        "/boot/",
        "/var/",
        "C:\\Windows\\",
        "C:\\Program Files\\",
        "/System/",
      ];

      for (const sysPath of systemPaths) {
        if (path.includes(sysPath)) {
          return {
            level: "critical",
            reason: `Operation in system directory: ${sysPath}`,
            ruleId: "file-system-root",
          };
        }
      }
      return null;
    },
  },
  {
    id: "file-overwrite",
    description: "Overwriting existing files",
    tools: ["write_file"],
    assess: (_, args) => {
      if (args.overwrite === true || args.force === true) {
        return {
          level: "medium",
          reason: "File overwrite requested",
          ruleId: "file-overwrite",
        };
      }
      return null;
    },
  },
  {
    id: "network-external",
    description: "External network requests",
    tools: ["http_request", "fetch", "web_search"],
    assess: (_, args) => {
      const url = String(args.url ?? "");
      // Internal URLs are lower risk
      if (url.startsWith("http://localhost") || url.startsWith("http://127.0.0.1")) {
        return null;
      }
      return {
        level: "low",
        reason: "External network request",
        ruleId: "network-external",
      };
    },
  },
  {
    id: "code-execution",
    description: "Dynamic code execution",
    tools: ["eval", "execute_code", "run_script"],
    assess: () => ({
      level: "high",
      reason: "Dynamic code execution",
      ruleId: "code-execution",
    }),
  },
  {
    id: "env-modification",
    description: "Environment variable modification",
    tools: ["shell", "set_env"],
    assess: (_, args) => {
      const command = String(args.command ?? "");
      if (command.includes("export ") || command.includes("set ") || args.name) {
        return {
          level: "medium",
          reason: "Environment variable modification",
          ruleId: "env-modification",
        };
      }
      return null;
    },
  },
];

// Risk level ordering
const RISK_ORDER: RiskLevel[] = ["none", "low", "medium", "high", "critical"];

function riskLevelValue(level: RiskLevel): number {
  return RISK_ORDER.indexOf(level);
}

/**
 * Create an approval service
 */
export function createApprovalService(): ApprovalService {
  const rules = new Map<string, RiskRule>();
  let handler: ApprovalHandler | null = null;
  let approvalThreshold: RiskLevel = "high"; // Default: require approval for high and critical

  // Add default rules
  for (const rule of DEFAULT_RISK_RULES) {
    rules.set(rule.id, rule);
  }

  function generateRequestId(): string {
    return `approval_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  }

  return {
    setHandler(h: ApprovalHandler): void {
      handler = h;
    },

    addRule(rule: RiskRule): void {
      rules.set(rule.id, rule);
    },

    removeRule(ruleId: string): boolean {
      return rules.delete(ruleId);
    },

    assessRisk(toolName: string, args: Record<string, unknown>): RiskAssessment {
      let highestRisk: RiskAssessment = {
        level: "none",
        reason: "No risks detected",
        ruleId: "",
      };

      for (const rule of rules.values()) {
        // Skip if rule doesn't apply to this tool
        if (rule.tools.length > 0 && !rule.tools.includes(toolName)) {
          continue;
        }

        const assessment = rule.assess(toolName, args);
        if (assessment && riskLevelValue(assessment.level) > riskLevelValue(highestRisk.level)) {
          highestRisk = assessment;
        }
      }

      return highestRisk;
    },

    async requestApproval(
      toolName: string,
      args: Record<string, unknown>,
      assessment: RiskAssessment
    ): Promise<ApprovalResponse> {
      if (!handler) {
        // No handler, auto-approve if below threshold
        if (this.isAutoApproved(assessment.level)) {
          return {
            requestId: generateRequestId(),
            decision: "approved",
            timestamp: Date.now(),
          };
        }

        // No handler but requires approval - deny by default
        return {
          requestId: generateRequestId(),
          decision: "denied",
          comment: "No approval handler configured",
          timestamp: Date.now(),
        };
      }

      const request: ApprovalRequest = {
        id: generateRequestId(),
        timestamp: Date.now(),
        toolName,
        arguments: args,
        riskLevel: assessment.level,
        reason: assessment.reason,
        timeoutMs: 60000, // 1 minute timeout
      };

      try {
        const response = await Promise.race([
          handler(request),
          new Promise<ApprovalResponse>((resolve) =>
            setTimeout(
              () =>
                resolve({
                  requestId: request.id,
                  decision: "timeout",
                  timestamp: Date.now(),
                }),
              request.timeoutMs
            )
          ),
        ]);

        return response;
      } catch (error) {
        return {
          requestId: request.id,
          decision: "denied",
          comment: `Approval error: ${error instanceof Error ? error.message : String(error)}`,
          timestamp: Date.now(),
        };
      }
    },

    requiresApproval(toolName: string, args: Record<string, unknown>): boolean {
      const assessment = this.assessRisk(toolName, args);
      return riskLevelValue(assessment.level) >= riskLevelValue(approvalThreshold);
    },

    getApprovalThreshold(): RiskLevel {
      return approvalThreshold;
    },

    setApprovalThreshold(level: RiskLevel): void {
      approvalThreshold = level;
    },

    isAutoApproved(level: RiskLevel): boolean {
      return riskLevelValue(level) < riskLevelValue(approvalThreshold);
    },
  };
}

/**
 * Create a tool wrapper that requires approval
 */
export function withApproval(
  approvalService: ApprovalService,
  execute: (name: string, args: Record<string, unknown>) => Promise<ToolResult>
): (name: string, args: Record<string, unknown>) => Promise<ToolResult> {
  return async (name: string, args: Record<string, unknown>): Promise<ToolResult> => {
    // Assess risk
    const assessment = approvalService.assessRisk(name, args);

    // Check if approval is required
    if (!approvalService.requiresApproval(name, args)) {
      return execute(name, args);
    }

    // Request approval
    const response = await approvalService.requestApproval(name, args, assessment);

    switch (response.decision) {
      case "approved":
        return execute(name, args);

      case "modified":
        if (response.modifiedArguments) {
          return execute(name, response.modifiedArguments);
        }
        return execute(name, args);

      case "denied":
        return {
          success: false,
          error: `Action denied by user: ${response.comment ?? "No reason provided"}`,
        };

      case "timeout":
        return {
          success: false,
          error: "Approval request timed out",
        };

      default:
        return {
          success: false,
          error: "Unknown approval decision",
        };
    }
  };
}
