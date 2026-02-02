/**
 * Agent Planner
 *
 * Generates execution plans for complex tasks using LLM.
 * Implements the "Plan" phase of Plan-Execute-Evaluate loop.
 */

import type { LLMMessage } from "@artemis/core";
import type { LLMProvider } from "./llm.js";
import type { ToolRegistry } from "./tools/index.js";
import {
  type ExecutionPlan,
  ExecutionPlanSchema,
  type PlanStep,
  PlanStepSchema,
  createPlanId,
} from "./types.js";

export interface PlannerOptions {
  llm: LLMProvider;
  toolRegistry: ToolRegistry;
  maxSteps?: number;
}

export interface Planner {
  /**
   * Generate an execution plan for a given goal
   */
  createPlan(goal: string, context?: LLMMessage[]): Promise<ExecutionPlan>;

  /**
   * Evaluate a plan step result and determine next action
   */
  evaluateStep(
    plan: ExecutionPlan,
    stepId: string,
    result: unknown,
    error?: string
  ): Promise<EvaluationResult>;

  /**
   * Replan after a failure
   */
  replan(
    originalPlan: ExecutionPlan,
    failedStepId: string,
    error: string,
    context?: LLMMessage[]
  ): Promise<ExecutionPlan>;
}

export interface EvaluationResult {
  /** Whether the step succeeded */
  success: boolean;
  /** Should continue to next step */
  shouldContinue: boolean;
  /** Explanation of evaluation */
  explanation: string;
  /** Suggested modifications to remaining steps */
  modifications?: Array<{ stepId: string; changes: Partial<PlanStep> }>;
  /** Is the overall goal achieved */
  goalAchieved: boolean;
}

const PLANNER_SYSTEM_PROMPT = `You are a task planning assistant. Your job is to break down complex tasks into simple, executable steps.

When creating a plan:
1. Analyze the goal and identify required sub-tasks
2. Order steps by dependencies (what must happen first)
3. Map each step to an available tool when possible
4. Keep steps atomic and testable
5. Include verification steps for critical operations

Output your plan as a JSON array of steps with this structure:
{
  "steps": [
    {
      "id": "step_1",
      "description": "Clear description of what this step does",
      "toolName": "tool_name_if_applicable",
      "toolArgs": { "arg1": "value1" },
      "dependsOn": ["step_0"]
    }
  ]
}

Available tools will be provided. Only use tools that are listed.`;

const EVALUATOR_SYSTEM_PROMPT = `You are a task evaluation assistant. Your job is to assess whether a step completed successfully and what should happen next.

When evaluating:
1. Check if the step result matches expectations
2. Determine if the error (if any) is recoverable
3. Decide if the plan should continue, modify, or abort
4. Check if the overall goal is now achieved

Output your evaluation as JSON:
{
  "success": true/false,
  "shouldContinue": true/false,
  "explanation": "Why this evaluation",
  "goalAchieved": true/false,
  "modifications": [
    { "stepId": "step_id", "changes": { "toolArgs": {...} } }
  ]
}`;

/**
 * Create a planner instance
 */
export function createPlanner(options: PlannerOptions): Planner {
  const { llm, toolRegistry, maxSteps = 10 } = options;

  // Get tool descriptions for the planner
  function getToolDescriptions(): string {
    const tools = toolRegistry.getDefinitions();
    return tools
      .map((t) => {
        const params = Object.entries(t.parameters)
          .map(([name, param]) => {
            const p = param as { description?: string; type?: string };
            return `  - ${name}: ${p.description ?? "No description"} (${p.type ?? "unknown"})`;
          })
          .join("\n");
        return `${t.name}: ${t.description}\nParameters:\n${params}`;
      })
      .join("\n\n");
  }

  return {
    async createPlan(goal: string, context?: LLMMessage[]): Promise<ExecutionPlan> {
      const toolDescriptions = getToolDescriptions();

      const messages: LLMMessage[] = [
        { role: "system", content: PLANNER_SYSTEM_PROMPT },
        {
          role: "user",
          content: `Available tools:\n${toolDescriptions}\n\n---\n\nCreate a plan for this goal: ${goal}`,
        },
      ];

      // Add context if provided
      if (context?.length) {
        messages.splice(1, 0, ...context.slice(-5)); // Last 5 context messages
      }

      const response = await llm.generate({
        messages: messages.map((m) => ({
          role: m.role as "user" | "assistant" | "system",
          content: m.content,
        })),
        tools: [], // Don't use tools for planning
      });

      // Parse the plan from response
      const plan = parsePlanFromResponse(response.content, goal, maxSteps);

      return plan;
    },

    async evaluateStep(
      plan: ExecutionPlan,
      stepId: string,
      result: unknown,
      error?: string
    ): Promise<EvaluationResult> {
      const step = plan.steps.find((s) => s.id === stepId);
      if (!step) {
        return {
          success: false,
          shouldContinue: false,
          explanation: `Step ${stepId} not found in plan`,
          goalAchieved: false,
        };
      }

      const remainingSteps = plan.steps.filter((s) => s.status === "pending" && s.id !== stepId);

      const messages: LLMMessage[] = [
        { role: "system", content: EVALUATOR_SYSTEM_PROMPT },
        {
          role: "user",
          content: `Goal: ${plan.goal}

Step executed: ${step.description}
Tool: ${step.toolName ?? "none"}
Result: ${JSON.stringify(result, null, 2)}
${error ? `Error: ${error}` : ""}

Remaining steps: ${remainingSteps.length}
${remainingSteps.map((s) => `- ${s.id}: ${s.description}`).join("\n")}

Evaluate this step result.`,
        },
      ];

      const response = await llm.generate({
        messages: messages.map((m) => ({
          role: m.role as "user" | "assistant" | "system",
          content: m.content,
        })),
        tools: [],
      });

      return parseEvaluationFromResponse(response.content, !error);
    },

    async replan(
      originalPlan: ExecutionPlan,
      failedStepId: string,
      error: string,
      context?: LLMMessage[]
    ): Promise<ExecutionPlan> {
      const failedStep = originalPlan.steps.find((s) => s.id === failedStepId);
      const completedSteps = originalPlan.steps.filter((s) => s.status === "completed");
      const toolDescriptions = getToolDescriptions();

      const messages: LLMMessage[] = [
        { role: "system", content: PLANNER_SYSTEM_PROMPT },
        {
          role: "user",
          content: `Available tools:\n${toolDescriptions}\n\n---\n\nOriginal goal: ${originalPlan.goal}

Completed steps:
${completedSteps.map((s) => `- ${s.description} (${s.status})`).join("\n") || "None"}

Failed step: ${failedStep?.description ?? failedStepId}
Error: ${error}

Create a new plan to achieve the goal, taking into account what has been completed and what failed.`,
        },
      ];

      if (context?.length) {
        messages.splice(1, 0, ...context.slice(-5));
      }

      const response = await llm.generate({
        messages: messages.map((m) => ({
          role: m.role as "user" | "assistant" | "system",
          content: m.content,
        })),
        tools: [],
      });

      return parsePlanFromResponse(response.content, originalPlan.goal, maxSteps);
    },
  };
}

/**
 * Parse execution plan from LLM response
 */
function parsePlanFromResponse(response: string, goal: string, maxSteps: number): ExecutionPlan {
  // Try to extract JSON from the response
  const jsonMatch = response.match(/\{[\s\S]*"steps"[\s\S]*\}/);

  if (!jsonMatch) {
    // No JSON found, create a simple single-step plan
    return {
      id: createPlanId(),
      goal,
      steps: [
        {
          id: "step_1",
          description: "Execute the task directly",
          dependsOn: [],
          status: "pending",
        },
      ],
      createdAt: Date.now(),
      status: "pending",
    };
  }

  try {
    const parsed = JSON.parse(jsonMatch[0]);
    const rawSteps = Array.isArray(parsed.steps) ? parsed.steps : [parsed];

    // Validate and limit steps
    const steps: PlanStep[] = rawSteps.slice(0, maxSteps).map((step: unknown, idx: number) => {
      const parsed = PlanStepSchema.safeParse(step);
      if (parsed.success) {
        return parsed.data;
      }
      // Create a valid step from partial data
      const partial = step as Record<string, unknown>;
      return {
        id: String(partial.id ?? `step_${idx + 1}`),
        description: String(partial.description ?? `Step ${idx + 1}`),
        toolName: partial.toolName ? String(partial.toolName) : undefined,
        toolArgs: partial.toolArgs as Record<string, unknown> | undefined,
        dependsOn: Array.isArray(partial.dependsOn) ? partial.dependsOn.map(String) : [],
        status: "pending" as const,
      };
    });

    const plan: ExecutionPlan = {
      id: createPlanId(),
      goal,
      steps,
      createdAt: Date.now(),
      status: "pending",
    };

    return ExecutionPlanSchema.parse(plan);
  } catch {
    // Parsing failed, return simple plan
    return {
      id: createPlanId(),
      goal,
      steps: [
        {
          id: "step_1",
          description: goal,
          dependsOn: [],
          status: "pending",
        },
      ],
      createdAt: Date.now(),
      status: "pending",
    };
  }
}

/**
 * Parse evaluation result from LLM response
 */
function parseEvaluationFromResponse(response: string, defaultSuccess: boolean): EvaluationResult {
  // Try to extract JSON
  const jsonMatch = response.match(/\{[\s\S]*\}/);

  if (!jsonMatch) {
    return {
      success: defaultSuccess,
      shouldContinue: defaultSuccess,
      explanation: response.slice(0, 200),
      goalAchieved: false,
    };
  }

  try {
    const parsed = JSON.parse(jsonMatch[0]);
    return {
      success: Boolean(parsed.success ?? defaultSuccess),
      shouldContinue: Boolean(parsed.shouldContinue ?? defaultSuccess),
      explanation: String(parsed.explanation ?? "No explanation"),
      modifications: parsed.modifications,
      goalAchieved: Boolean(parsed.goalAchieved ?? false),
    };
  } catch {
    return {
      success: defaultSuccess,
      shouldContinue: defaultSuccess,
      explanation: "Could not parse evaluation",
      goalAchieved: false,
    };
  }
}
