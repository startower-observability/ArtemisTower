/**
 * Agent Engine
 *
 * Implements the Plan-Execute-Evaluate loop for autonomous task completion.
 */

import { type LLMMessage, createTokenStore, redactSecrets, tokenizeSecrets } from "@artemis/core";
import type { TokenStore } from "@artemis/core/security";
import type { MemoryService } from "@artemis/memory";
import { createLLMProvider, toLLMMessages } from "./llm.js";
import { type Planner, createPlanner } from "./planner.js";
import { type ToolRegistry, createToolRegistry, registerBuiltinTools } from "./tools/index.js";
import {
  type AgentConfig,
  type AgentEvent,
  type AgentEventHandler,
  type AgentRunOptions,
  type AgentRunResult,
  type AgentTurn,
  DEFAULT_AGENT_CONFIG,
  type ExecutionPlan,
  type TokenUsage,
  type ToolCallResult,
  createTurnId,
} from "./types.js";

export interface AgentOptions {
  config: Partial<AgentConfig> & {
    id: string;
    name: string;
    sessionId: string;
    llm: AgentConfig["llm"];
  };
  memory?: MemoryService;
  toolRegistry?: ToolRegistry;
  tokenStore?: TokenStore;
  onEvent?: AgentEventHandler;
}

export interface Agent {
  /** Run the agent with a user message */
  run(options: AgentRunOptions): Promise<AgentRunResult>;

  /** Get agent configuration */
  getConfig(): AgentConfig;

  /** Get tool registry */
  getToolRegistry(): ToolRegistry;

  /** Update configuration */
  updateConfig(updates: Partial<AgentConfig>): void;

  /** Stop the current run */
  stop(): void;
}

/**
 * Create a new agent
 */
export function createAgent(options: AgentOptions): Agent {
  // Merge with defaults
  const config: AgentConfig = {
    ...DEFAULT_AGENT_CONFIG,
    ...options.config,
  };

  // Create LLM provider
  const llm = createLLMProvider(config.llm);

  // Create or use provided token store
  const tokenStore = options.tokenStore ?? createTokenStore();

  // Create or use provided tool registry
  const toolRegistry = options.toolRegistry ?? createToolRegistry({ tokenStore });

  // Register built-in tools if using new registry
  if (!options.toolRegistry) {
    registerBuiltinTools(toolRegistry);
  }

  // Register configured tools
  for (const toolDef of config.tools) {
    if (!toolRegistry.has(toolDef.name)) {
      // Skip tools without handlers (they should be pre-registered)
      console.warn(`Tool "${toolDef.name}" has no handler registered`);
    }
  }

  // Create planner for planning mode
  let planner: Planner | null = null;
  if (config.planningEnabled) {
    planner = createPlanner({ llm, toolRegistry });
  }

  // Abort controller for stopping
  let abortController: AbortController | null = null;

  return {
    async run(runOptions: AgentRunOptions): Promise<AgentRunResult> {
      const startTime = Date.now();
      const turns: AgentTurn[] = [];
      const totalTokens: TokenUsage = { promptTokens: 0, completionTokens: 0, totalTokens: 0 };

      // Create abort controller
      abortController = new AbortController();
      const signal = runOptions.signal
        ? combineSignals(runOptions.signal, abortController.signal)
        : abortController.signal;

      const maxTurns = runOptions.maxTurns ?? config.maxTurns;
      const onEvent = runOptions.onEvent ?? options.onEvent;

      // Build initial messages
      const messages: LLMMessage[] = [
        { role: "system", content: config.systemPrompt },
        { role: "user", content: runOptions.message },
      ];

      // Add attachments if present
      if (runOptions.attachments?.length) {
        const attachmentInfo = runOptions.attachments
          .map((a) => `- ${a.name ?? a.url} (${a.type})`)
          .join("\n");
        messages[messages.length - 1] = {
          role: "user",
          content: `${runOptions.message}\n\nAttachments:\n${attachmentInfo}`,
        };
      }

      // Restore context from memory if available
      if (options.memory) {
        const context = await options.memory.loadSession(config.sessionId);
        if (context.length > 0) {
          // Insert context after system prompt
          messages.splice(1, 0, ...context.slice(-10)); // Last 10 messages
        }
      }

      try {
        let turnCount = 0;
        let currentPlan: ExecutionPlan | null = null;

        // Planning Phase: Generate execution plan if planning is enabled
        if (planner && config.planningEnabled) {
          currentPlan = await planner.createPlan(runOptions.message, messages);
          await emitEvent(onEvent, { type: "plan_created", plan: currentPlan });

          // Execute plan steps
          return await executePlan(
            currentPlan,
            planner,
            toolRegistry,
            messages,
            onEvent,
            options.memory,
            config,
            signal,
            startTime
          );
        }

        // Standard execution loop (no planning)
        while (turnCount < maxTurns) {
          if (signal.aborted) {
            throw new Error("Agent run aborted");
          }

          turnCount++;
          await emitEvent(onEvent, { type: "turn_start", turn: turnCount });

          // Generate response
          const turnStart = Date.now();
          const response = await llm.generate({
            messages: toLLMMessages(messages),
            tools: toolRegistry.getDefinitions(),
            signal,
          });

          // Update token usage
          totalTokens.promptTokens += response.tokenUsage.promptTokens;
          totalTokens.completionTokens += response.tokenUsage.completionTokens;
          totalTokens.totalTokens += response.tokenUsage.totalTokens;

          // Create turn record
          const turn: AgentTurn = {
            id: createTurnId(),
            timestamp: Date.now(),
            input: [...messages],
            output: { role: "assistant", content: response.content },
            thinkingTime: Date.now() - turnStart,
            tokenUsage: response.tokenUsage,
          };

          // Add toolCalls if present
          if (response.toolCalls.length > 0) {
            turn.toolCalls = response.toolCalls;
          }

          // Handle tool calls
          if (response.toolCalls.length > 0) {
            const toolResults: ToolCallResult[] = [];

            for (const call of response.toolCalls) {
              await emitEvent(onEvent, { type: "tool_call_start", call });

              const callStart = Date.now();
              const result = await toolRegistry.execute(call.name, call.arguments);
              const callEnd = Date.now();

              const callResult: ToolCallResult = {
                callId: call.id,
                name: call.name,
                result,
                durationMs: callEnd - callStart,
              };

              toolResults.push(callResult);
              await emitEvent(onEvent, { type: "tool_call_end", result: callResult });

              // Add tool result to messages
              const sanitizedContent =
                config.sanitizeToolResults !== false
                  ? sanitizeToolResult(result, tokenStore)
                  : JSON.stringify(result);

              messages.push({
                role: "tool",
                content: sanitizedContent,
                name: call.name,
                toolCallId: call.id,
              });

              // Record in memory
              if (options.memory) {
                await options.memory.recordToolCall(
                  config.sessionId,
                  call.name,
                  call.arguments,
                  result,
                  config.id
                );
              }
            }

            turn.toolResults = toolResults;

            // Check if all tools succeeded
            const allSuccess = toolResults.every((r) => r.result.success);

            // Handle failures with self-correction
            if (!allSuccess && config.selfCorrectionEnabled) {
              const failedTools = toolResults.filter((r) => !r.result.success);
              const errorSummary = failedTools
                .map((r) => `${r.name}: ${r.result.error}`)
                .join("; ");

              messages.push({
                role: "user",
                content: `Some tools failed: ${errorSummary}. Please try an alternative approach or explain why you cannot complete the task.`,
              });
            }
          } else {
            // No tool calls - add assistant response
            messages.push({ role: "assistant", content: response.content });
          }

          turns.push(turn);
          await emitEvent(onEvent, { type: "turn_end", turn });

          // Save to memory
          if (options.memory) {
            await options.memory.saveMessage(config.sessionId, turn.output);
            await options.memory.recordMessage(config.sessionId, turn.output, config.id);
          }

          // Check if done (no tool calls and has content)
          if (response.toolCalls.length === 0 && response.content) {
            const finalResponse = response.content;

            await emitEvent(onEvent, {
              type: "done",
              result: finalResponse,
              turns: turnCount,
            });

            return {
              response: finalResponse,
              turns,
              tokenUsage: totalTokens,
              durationMs: Date.now() - startTime,
              success: true,
            };
          }

          // Check finish reason
          if (response.finishReason === "stop" && response.content) {
            await emitEvent(onEvent, {
              type: "done",
              result: response.content,
              turns: turnCount,
            });

            return {
              response: response.content,
              turns,
              tokenUsage: totalTokens,
              durationMs: Date.now() - startTime,
              success: true,
            };
          }
        }

        // Max turns reached
        const lastResponse = turns[turns.length - 1]?.output.content ?? "Max turns reached";

        return {
          response: lastResponse,
          turns,
          tokenUsage: totalTokens,
          durationMs: Date.now() - startTime,
          success: false,
          error: "Maximum turns reached without completion",
        };
      } catch (error) {
        const errorMessage = error instanceof Error ? error.message : String(error);

        await emitEvent(onEvent, {
          type: "error",
          error: error instanceof Error ? error : new Error(errorMessage),
          recoverable: false,
        });

        return {
          response: "",
          turns,
          tokenUsage: totalTokens,
          durationMs: Date.now() - startTime,
          success: false,
          error: errorMessage,
        };
      } finally {
        abortController = null;
      }
    },

    getConfig(): AgentConfig {
      return { ...config };
    },

    getToolRegistry(): ToolRegistry {
      return toolRegistry;
    },

    updateConfig(updates: Partial<AgentConfig>): void {
      Object.assign(config, updates);
    },

    stop(): void {
      abortController?.abort();
    },
  };
}

function sanitizeToolResult(result: unknown, tokenStore: TokenStore): string {
  let content = typeof result === "string" ? result : JSON.stringify(result);

  content = redactSecrets(content);

  const { output } = tokenizeSecrets(content, {
    store: tokenStore,
    prefix: "__tool_result",
  });

  return typeof output === "string" ? output : JSON.stringify(output);
}

/**
 * Emit an event to the handler
 */
async function emitEvent(handler: AgentEventHandler | undefined, event: AgentEvent): Promise<void> {
  if (handler) {
    await handler(event);
  }
}

/**
 * Combine multiple abort signals
 */
function combineSignals(...signals: AbortSignal[]): AbortSignal {
  const controller = new AbortController();

  for (const signal of signals) {
    if (signal.aborted) {
      controller.abort();
      break;
    }
    signal.addEventListener("abort", () => controller.abort());
  }

  return controller.signal;
}

/**
 * Execute a plan step by step with evaluation
 */
async function executePlan(
  plan: ExecutionPlan,
  planner: Planner,
  toolRegistry: ToolRegistry,
  messages: LLMMessage[],
  onEvent: AgentEventHandler | undefined,
  memory: MemoryService | undefined,
  config: AgentConfig,
  signal: AbortSignal,
  startTime: number
): Promise<AgentRunResult> {
  const turns: AgentTurn[] = [];
  const totalTokens: TokenUsage = { promptTokens: 0, completionTokens: 0, totalTokens: 0 };
  let currentPlan = plan;

  for (const step of currentPlan.steps) {
    if (signal.aborted) {
      throw new Error("Agent run aborted");
    }

    // Skip completed or skipped steps
    if (step.status === "completed" || step.status === "skipped") {
      continue;
    }

    // Check dependencies
    const dependenciesMet = step.dependsOn.every((depId) => {
      const dep = currentPlan.steps.find((s) => s.id === depId);
      return dep?.status === "completed";
    });

    if (!dependenciesMet) {
      step.status = "skipped";
      continue;
    }

    // Execute step
    step.status = "running";
    const turnStart = Date.now();

    try {
      let stepResult: unknown;
      let stepError: string | undefined;

      if (step.toolName && toolRegistry.has(step.toolName)) {
        // Execute tool
        await emitEvent(onEvent, {
          type: "tool_call_start",
          call: { id: step.id, name: step.toolName, arguments: step.toolArgs ?? {} },
        });

        const result = await toolRegistry.execute(step.toolName, step.toolArgs ?? {});
        stepResult = result;

        await emitEvent(onEvent, {
          type: "tool_call_end",
          result: {
            callId: step.id,
            name: step.toolName,
            result,
            durationMs: Date.now() - turnStart,
          },
        });

        if (!result.success) {
          stepError = result.error ?? "Tool execution failed";
        }

        // Record in memory
        if (memory) {
          await memory.recordToolCall(
            config.sessionId,
            step.toolName,
            step.toolArgs ?? {},
            result,
            config.id
          );
        }
      } else {
        // Non-tool step, just mark as completed
        stepResult = { completed: true, description: step.description };
      }

      // Create turn record
      const turn: AgentTurn = {
        id: createTurnId(),
        timestamp: Date.now(),
        input: messages,
        output: {
          role: "assistant",
          content: `Executed step: ${step.description}\nResult: ${JSON.stringify(stepResult)}`,
        },
        thinkingTime: Date.now() - turnStart,
        plan: currentPlan,
      };

      if (step.toolName) {
        turn.toolCalls = [{ id: step.id, name: step.toolName, arguments: step.toolArgs ?? {} }];
        turn.toolResults = [
          {
            callId: step.id,
            name: step.toolName,
            result: stepResult as import("@artemis/core").ToolResult,
            durationMs: Date.now() - turnStart,
          },
        ];
      }

      turns.push(turn);
      await emitEvent(onEvent, { type: "turn_end", turn });

      // Evaluate step
      const evaluation = await planner.evaluateStep(currentPlan, step.id, stepResult, stepError);

      if (evaluation.goalAchieved) {
        step.status = "completed";
        step.result = stepResult;
        currentPlan.status = "completed";

        await emitEvent(onEvent, {
          type: "done",
          result: evaluation.explanation,
          turns: turns.length,
        });

        return {
          response: evaluation.explanation,
          turns,
          tokenUsage: totalTokens,
          durationMs: Date.now() - startTime,
          success: true,
        };
      }

      if (evaluation.success) {
        step.status = "completed";
        step.result = stepResult;

        // Apply modifications if any
        if (evaluation.modifications) {
          for (const mod of evaluation.modifications) {
            const targetStep = currentPlan.steps.find((s) => s.id === mod.stepId);
            if (targetStep) {
              Object.assign(targetStep, mod.changes);
            }
          }
        }
      } else if (!evaluation.shouldContinue) {
        // Step failed and we shouldn't continue - try replanning
        step.status = "failed";
        step.error = stepError;

        const newPlan = await planner.replan(
          currentPlan,
          step.id,
          stepError ?? "Step failed",
          messages
        );

        await emitEvent(onEvent, { type: "plan_created", plan: newPlan });
        currentPlan = newPlan;
      } else {
        // Step failed but we should continue
        step.status = "failed";
        step.error = stepError;
      }
    } catch (error) {
      step.status = "failed";
      step.error = error instanceof Error ? error.message : String(error);

      // Try replanning on error
      try {
        const newPlan = await planner.replan(currentPlan, step.id, step.error, messages);
        await emitEvent(onEvent, { type: "plan_created", plan: newPlan });
        currentPlan = newPlan;
      } catch {
        // Replanning failed, abort
        currentPlan.status = "failed";
        throw error;
      }
    }
  }

  // All steps completed
  currentPlan.status = "completed";
  const completedSteps = currentPlan.steps.filter((s) => s.status === "completed");
  const summary = completedSteps.map((s) => `- ${s.description}: completed`).join("\n");

  await emitEvent(onEvent, {
    type: "done",
    result: `Plan completed.\n\n${summary}`,
    turns: turns.length,
  });

  return {
    response: `Plan completed successfully.\n\n${summary}`,
    turns,
    tokenUsage: totalTokens,
    durationMs: Date.now() - startTime,
    success: true,
  };
}
