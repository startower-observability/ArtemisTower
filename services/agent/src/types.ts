/**
 * Agent types and schemas
 */

import type { LLMMessage, ToolDefinition, ToolResult } from "@artemis/core";
import { z } from "zod";

// Agent state
export type AgentState = "idle" | "planning" | "executing" | "evaluating" | "error" | "done";

// LLM Provider configuration
export const LLMProviderConfigSchema = z.object({
  provider: z.enum(["openai", "anthropic", "google", "antigravity"]),
  model: z.string().min(1),
  apiKey: z.string().optional(),
  baseUrl: z.string().url().optional(),
  maxTokens: z.number().int().positive().default(4096),
  temperature: z.number().min(0).max(2).default(0.7),
});

export type LLMProviderConfig = z.infer<typeof LLMProviderConfigSchema>;

// Plan step
export const PlanStepSchema = z.object({
  id: z.string().min(1),
  description: z.string().min(1),
  toolName: z.string().optional(),
  toolArgs: z.record(z.string(), z.unknown()).optional(),
  dependsOn: z.array(z.string()).default([]),
  status: z.enum(["pending", "running", "completed", "failed", "skipped"]).default("pending"),
  result: z.unknown().optional(),
  error: z.string().optional(),
});

export type PlanStep = z.infer<typeof PlanStepSchema>;

// Execution plan
export const ExecutionPlanSchema = z.object({
  id: z.string().uuid(),
  goal: z.string().min(1),
  steps: z.array(PlanStepSchema),
  createdAt: z.number().int().positive(),
  status: z.enum(["pending", "running", "completed", "failed"]).default("pending"),
});

export type ExecutionPlan = z.infer<typeof ExecutionPlanSchema>;

// Tool call request
export interface ToolCall {
  id: string;
  name: string;
  arguments: Record<string, unknown>;
}

// Tool call result
export interface ToolCallResult {
  callId: string;
  name: string;
  result: ToolResult;
  durationMs: number;
}

// Agent turn (one iteration of the loop)
export interface AgentTurn {
  id: string;
  timestamp: number;
  input: LLMMessage[];
  output: LLMMessage;
  toolCalls?: ToolCall[];
  toolResults?: ToolCallResult[];
  plan?: ExecutionPlan;
  thinkingTime?: number;
  tokenUsage?: TokenUsage;
}

// Token usage tracking
export interface TokenUsage {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
}

// Agent configuration
export interface AgentConfig {
  /** Agent ID */
  id: string;
  /** Agent name */
  name: string;
  /** System prompt */
  systemPrompt: string;
  /** LLM provider configuration */
  llm: LLMProviderConfig;
  /** Available tools */
  tools: ToolDefinition[];
  /** Maximum turns before stopping */
  maxTurns: number;
  /** Maximum retries for failed tool calls */
  maxRetries: number;
  /** Enable planning mode (generate plan before execution) */
  planningEnabled: boolean;
  /** Enable self-correction on errors */
  selfCorrectionEnabled: boolean;
  /** Session ID for memory */
  sessionId: string;
  /** Sanitize tool results before sending to LLM */
  sanitizeToolResults?: boolean;
}

// Agent events
export type AgentEvent =
  | { type: "turn_start"; turn: number }
  | { type: "turn_end"; turn: AgentTurn }
  | { type: "plan_created"; plan: ExecutionPlan }
  | { type: "tool_call_start"; call: ToolCall }
  | { type: "tool_call_end"; result: ToolCallResult }
  | { type: "error"; error: Error; recoverable: boolean }
  | { type: "done"; result: string; turns: number };

// Agent event handler
export type AgentEventHandler = (event: AgentEvent) => void | Promise<void>;

// Agent run options
export interface AgentRunOptions {
  /** Initial user message */
  message: string;
  /** Attached files/media */
  attachments?: Array<{ type: string; url: string; name?: string }>;
  /** Override max turns for this run */
  maxTurns?: number;
  /** Abort signal */
  signal?: AbortSignal;
  /** Event handler */
  onEvent?: AgentEventHandler;
}

// Agent run result
export interface AgentRunResult {
  /** Final response */
  response: string;
  /** All turns in this run */
  turns: AgentTurn[];
  /** Total token usage */
  tokenUsage: TokenUsage;
  /** Total duration in ms */
  durationMs: number;
  /** Whether the run completed successfully */
  success: boolean;
  /** Error if failed */
  error?: string;
}

// Default agent configuration
export const DEFAULT_AGENT_CONFIG: Omit<AgentConfig, "id" | "name" | "sessionId" | "llm"> = {
  systemPrompt: `You are a helpful AI assistant. You have access to tools to help complete tasks.

When given a task:
1. Think step by step about how to accomplish it
2. Use available tools when needed
3. If a tool fails, try an alternative approach
4. Provide clear, concise responses

Be accurate, helpful, and honest. If you don't know something, say so.`,
  tools: [],
  maxTurns: 20,
  maxRetries: 3,
  planningEnabled: false,
  selfCorrectionEnabled: true,
  sanitizeToolResults: true,
};

// Utility to create a unique turn ID
export function createTurnId(): string {
  return `turn_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

// Utility to create a unique plan ID
export function createPlanId(): string {
  return crypto.randomUUID();
}
