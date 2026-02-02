/**
 * @artemis/gateway - Request Validator
 *
 * Validates incoming requests against schemas and policies.
 */

import type { SecurityPolicy, SecurityRule, SecurityViolation } from "./types.js";
import { type GatewayRequest, GatewayRequestSchema } from "./types.js";

export interface RequestValidator {
  /**
   * Validate a request against schema and policies
   */
  validate(request: unknown): ValidationResult;

  /**
   * Add a security policy
   */
  addPolicy(policy: SecurityPolicy): void;

  /**
   * Remove a security policy by name
   */
  removePolicy(name: string): boolean;

  /**
   * Get all active policies
   */
  getPolicies(): SecurityPolicy[];

  /**
   * Enable/disable a policy
   */
  setEnabled(name: string, enabled: boolean): boolean;
}

export interface ValidationResult {
  valid: boolean;
  request?: GatewayRequest;
  violations: SecurityViolation[];
}

/**
 * Create a request validator instance
 */
export function createRequestValidator(policies: SecurityPolicy[] = []): RequestValidator {
  const activePolicies = new Map<string, SecurityPolicy>();

  // Initialize with provided policies
  for (const policy of policies) {
    activePolicies.set(policy.name, policy);
  }

  return {
    validate(rawRequest: unknown): ValidationResult {
      const violations: SecurityViolation[] = [];

      // Step 1: Schema validation
      const parseResult = GatewayRequestSchema.safeParse(rawRequest);

      if (!parseResult.success) {
        const issues = parseResult.error.issues.map((issue) => ({
          path: issue.path.join("."),
          message: issue.message,
        }));

        violations.push({
          type: "invalid_request",
          severity: "medium",
          message: "Request validation failed",
          details: { issues },
        });

        return { valid: false, violations };
      }

      const request = parseResult.data;

      // Step 2: Apply security policies
      const sortedPolicies = Array.from(activePolicies.values())
        .filter((p) => p.enabled)
        .sort((a, b) => a.priority - b.priority);

      for (const policy of sortedPolicies) {
        // Check if policy applies to this channel
        if (policy.channels && !policy.channels.includes(request.channel)) {
          continue;
        }

        // Check if policy applies to this user
        if (policy.users && !policy.users.includes(request.userId)) {
          continue;
        }

        // Apply rules
        for (const rule of policy.rules) {
          const ruleViolation = applyRule(rule, request);
          if (ruleViolation) {
            // Handle based on action
            if (rule.action === "block") {
              violations.push(ruleViolation);
            } else if (rule.action === "flag") {
              // Add as warning but don't block
              ruleViolation.severity = "low";
              violations.push(ruleViolation);
            }
            // 'log' and 'allow' actions don't add violations
          }
        }
      }

      // Check for blocking violations
      const hasBlockingViolation = violations.some(
        (v) => v.severity === "high" || v.severity === "critical"
      );

      return {
        valid: !hasBlockingViolation,
        request,
        violations,
      };
    },

    addPolicy(policy: SecurityPolicy): void {
      activePolicies.set(policy.name, policy);
    },

    removePolicy(name: string): boolean {
      return activePolicies.delete(name);
    },

    getPolicies(): SecurityPolicy[] {
      return Array.from(activePolicies.values());
    },

    setEnabled(name: string, enabled: boolean): boolean {
      const policy = activePolicies.get(name);
      if (policy) {
        policy.enabled = enabled;
        return true;
      }
      return false;
    },
  };
}

/**
 * Apply a single security rule to a request
 */
function applyRule(rule: SecurityRule, request: GatewayRequest): SecurityViolation | null {
  switch (rule.type) {
    case "length":
      return applyLengthRule(rule.config, request);
    case "pattern":
      return applyPatternRule(rule.config, request);
    case "rate":
      // Rate limiting is handled separately
      return null;
    case "custom":
      return applyCustomRule(rule.config, request);
    default:
      return null;
  }
}

/**
 * Apply length-based rule
 */
function applyLengthRule(
  config: Record<string, unknown>,
  request: GatewayRequest
): SecurityViolation | null {
  const maxLength = config.maxLength as number | undefined;
  const minLength = config.minLength as number | undefined;

  if (maxLength !== undefined && request.content.length > maxLength) {
    return {
      type: "content_too_long",
      severity: "medium",
      message: `Content exceeds maximum length of ${maxLength} characters`,
      details: { length: request.content.length, maxLength },
    };
  }

  if (minLength !== undefined && request.content.length < minLength) {
    return {
      type: "invalid_request",
      severity: "low",
      message: `Content is shorter than minimum length of ${minLength} characters`,
      details: { length: request.content.length, minLength },
    };
  }

  return null;
}

/**
 * Apply pattern-based rule
 */
function applyPatternRule(
  config: Record<string, unknown>,
  request: GatewayRequest
): SecurityViolation | null {
  const pattern = config.pattern as string | undefined;
  const flags = (config.flags as string) ?? "i";
  const mustMatch = config.mustMatch as boolean | undefined;

  if (!pattern) return null;

  try {
    const regex = new RegExp(pattern, flags);
    const matches = regex.test(request.content);

    if (mustMatch && !matches) {
      return {
        type: "invalid_request",
        severity: "low",
        message: "Content does not match required pattern",
        details: { pattern },
      };
    }

    if (!mustMatch && matches) {
      return {
        type: "forbidden_pattern",
        severity: (config.severity as SecurityViolation["severity"]) ?? "medium",
        message: "Content matches forbidden pattern",
        details: { pattern },
      };
    }
  } catch {
    // Invalid regex, skip
  }

  return null;
}

/**
 * Apply custom rule with function
 */
function applyCustomRule(
  config: Record<string, unknown>,
  request: GatewayRequest
): SecurityViolation | null {
  const check = config.check as ((req: GatewayRequest) => boolean) | undefined;
  const message = (config.message as string) ?? "Custom rule violation";
  const severity = (config.severity as SecurityViolation["severity"]) ?? "medium";

  if (check?.(request)) {
    return {
      type: "forbidden_pattern",
      severity,
      message,
      details: config.details as Record<string, unknown>,
    };
  }

  return null;
}
