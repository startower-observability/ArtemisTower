/**
 * @artemis/agent
 *
 * Agent Runtime service.
 * Implements the Plan-Execute-Evaluate loop with LLM integration.
 */

import { type BusClient, createClient } from "@artemis/bus";
import { type LLMProvider as LLMProviderType, createTokenStore } from "@artemis/core";
import { createAgentMetrics } from "@artemis/core/metrics";
import {
  CORRELATION_ID_HEADER,
  createTracer,
  extractCorrelationId,
  generateCorrelationId,
  withSpan,
} from "@artemis/core/tracing";
import { type Agent, createAgent } from "./agent.js";
import { createToolRegistry, registerBuiltinTools } from "./tools/index.js";
import type { RegisteredTool } from "./tools/registry.js";

export const VERSION = "0.1.0";

// Types
export {
  type AgentState,
  type AgentConfig,
  type AgentEvent,
  type AgentEventHandler,
  type AgentRunOptions,
  type AgentRunResult,
  type AgentTurn,
  type ExecutionPlan,
  type PlanStep,
  type ToolCall,
  type ToolCallResult,
  type TokenUsage,
  type LLMProviderConfig,
  LLMProviderConfigSchema,
  PlanStepSchema,
  ExecutionPlanSchema,
  DEFAULT_AGENT_CONFIG,
  createTurnId,
  createPlanId,
} from "./types.js";

// Agent
export { createAgent, type Agent, type AgentOptions } from "./agent.js";

// Planner
export {
  createPlanner,
  type Planner,
  type PlannerOptions,
  type EvaluationResult,
} from "./planner.js";

// Approval
export {
  createApprovalService,
  withApproval,
  type ApprovalService,
  type ApprovalRequest,
  type ApprovalResponse,
  type ApprovalHandler,
  type ApprovalDecision,
  type RiskLevel,
  type RiskRule,
  type RiskAssessment,
} from "./approval.js";

// LLM Provider
export {
  createLLMProvider,
  createResilientLLMProvider,
  toLLMMessages,
  CircuitOpenError,
  type LLMProvider,
  type LLMResponse,
  type LLMCircuitBreakerOptions,
} from "./llm.js";

// Tools
export {
  createToolRegistry,
  defineTool,
  registerBuiltinTools,
  type ToolRegistry,
  type ToolHandler,
  type RegisteredTool,
  type ToolParameter,
} from "./tools/index.js";

// Multi-Agent System
export * from "./multi-agent/index.js";

/**
 * Service configuration from environment
 */
export interface AgentServiceConfig {
  port: number;
  host: string;
  busSocketPath: string;
  logLevel: string;
  llmProvider: LLMProviderType;
  llmModel: string;
  maxTurns: number;
  planningEnabled: boolean;
}

function getServiceConfig(): AgentServiceConfig {
  return {
    port: Number.parseInt(process.env.PORT ?? "3002", 10),
    host: process.env.HOST ?? "0.0.0.0",
    busSocketPath: process.env.BUS_SOCKET_PATH ?? "/tmp/artemis.sock",
    logLevel: process.env.LOG_LEVEL ?? "info",
    llmProvider: (process.env.DEFAULT_LLM_PROVIDER ?? "anthropic") as LLMProviderType,
    llmModel: process.env.DEFAULT_LLM_MODEL ?? "claude-sonnet-4-20250514",
    maxTurns: Number.parseInt(process.env.AGENT_MAX_TURNS ?? "10", 10),
    planningEnabled: process.env.AGENT_PLANNING_ENABLED !== "false",
  };
}

// Get API key for provider
function getApiKey(provider: LLMProviderType): string | undefined {
  const envKeys: Record<LLMProviderType, string> = {
    openai: "OPENAI_API_KEY",
    anthropic: "ANTHROPIC_API_KEY",
    google: "GOOGLE_AI_API_KEY",
    antigravity: "ANTIGRAVITY_API_KEY",
  };
  return process.env[envKeys[provider]];
}

export interface AgentService {
  agent: Agent;
  busClient: BusClient | null;
  httpServer: ReturnType<typeof Bun.serve>;
  shutdown(): Promise<void>;
}

// Track active runs for stats
interface RuntimeStats {
  totalRuns: number;
  activeRuns: number;
  successfulRuns: number;
  failedRuns: number;
  totalTokensUsed: number;
  averageRunTimeMs: number;
  startTime: number;
}

/**
 * Start the Agent Runtime service with HTTP server and IPC bus
 */
export async function startAgentRuntime(): Promise<AgentService> {
  const config = getServiceConfig();
  const serviceStartTime = Date.now();

  console.log(`[agent] Starting Agent Runtime v${VERSION}...`);
  console.log(`[agent] Port: ${config.port}, Provider: ${config.llmProvider}/${config.llmModel}`);

  // Create metrics instance
  const metrics = createAgentMetrics();

  // Runtime statistics
  const stats: RuntimeStats = {
    totalRuns: 0,
    activeRuns: 0,
    successfulRuns: 0,
    failedRuns: 0,
    totalTokensUsed: 0,
    averageRunTimeMs: 0,
    startTime: serviceStartTime,
  };
  let totalRunTime = 0;

  // Initialize tracer
  const tracingConfig: Parameters<typeof createTracer>[1] = {
    serviceVersion: VERSION,
    environment: process.env.NODE_ENV ?? "development",
  };
  if (process.env.OTLP_ENDPOINT) {
    tracingConfig.otlpEndpoint = process.env.OTLP_ENDPOINT;
  }
  const tracer = createTracer("agent", tracingConfig);

  // Create shared tool registry
  const tokenStore = createTokenStore();
  const toolRegistry = createToolRegistry({ tokenStore });
  registerBuiltinTools(toolRegistry);

  // Create default agent for the runtime
  const apiKey = getApiKey(config.llmProvider);
  const agent = createAgent({
    config: {
      id: "runtime-agent",
      name: "Artemis",
      sessionId: "runtime",
      llm: {
        provider: config.llmProvider,
        model: config.llmModel,
        apiKey,
        maxTokens: 4096,
        temperature: 0.7,
      },
      maxTurns: config.maxTurns,
      planningEnabled: config.planningEnabled,
    },
    toolRegistry,
    tokenStore,
    onEvent: (event) => {
      // Update metrics based on agent events
      switch (event.type) {
        case "turn_start": {
          metrics.activeConnections.inc({ type: "turn" });
          break;
        }
        case "turn_end": {
          metrics.activeConnections.dec({ type: "turn" });
          // Track LLM latency using thinkingTime
          if (event.turn.thinkingTime) {
            metrics.llmLatency.observe(
              { provider: config.llmProvider, model: config.llmModel },
              event.turn.thinkingTime / 1000
            );
          }
          // Track token usage
          if (event.turn.tokenUsage) {
            metrics.contextTokens.observe({ type: "prompt" }, event.turn.tokenUsage.promptTokens);
            metrics.contextTokens.observe(
              { type: "completion" },
              event.turn.tokenUsage.completionTokens
            );
          }
          break;
        }
        case "tool_call_start": {
          metrics.activeConnections.inc({ type: "tool" });
          break;
        }
        case "tool_call_end": {
          metrics.activeConnections.dec({ type: "tool" });
          const toolName = event.result.name;
          const status = event.result.result.success ? "success" : "error";
          metrics.toolExecutions.inc({ tool: toolName, status });
          if (event.result.durationMs) {
            metrics.toolDuration.observe({ tool: toolName }, event.result.durationMs / 1000);
          }
          break;
        }
        case "error": {
          const errorType = event.recoverable ? "recoverable" : "fatal";
          metrics.errorsTotal.inc({ type: errorType, code: "agent_error" });
          break;
        }
        case "done": {
          metrics.messagesProcessed.inc({
            channel: "runtime",
            direction: "outbound",
            status: "success",
          });
          break;
        }
      }

      // Original logging
      if (config.logLevel === "debug") {
        console.log("[agent] Event:", event.type);
      }
    },
  });

  // Connect to IPC bus
  let busClient: BusClient | null = null;
  try {
    busClient = createClient({
      socketPath: config.busSocketPath,
      clientId: "agent",
      reconnect: true,
      reconnectDelayMs: 1000,
    });
    await busClient.connect();
    console.log(`[agent] Connected to IPC bus at ${config.busSocketPath}`);

    // Handle run requests from orchestrator
    busClient.onMessage(async (message) => {
      if (message.type === "command" && message.payload) {
        const payload = message.payload as {
          action?: string;
          sessionId?: string;
          message?: string;
        };
        if (payload.action === "run" && payload.message) {
          const runStart = Date.now();
          stats.totalRuns++;
          stats.activeRuns++;

          try {
            const result = await agent.run({ message: payload.message });
            stats.successfulRuns++;
            stats.totalTokensUsed += result.tokenUsage.totalTokens;

            const runTime = Date.now() - runStart;
            totalRunTime += runTime;
            stats.averageRunTimeMs = totalRunTime / stats.totalRuns;

            console.log(`[agent] Run completed in ${runTime}ms`);
          } catch (error) {
            stats.failedRuns++;
            console.error("[agent] Run failed:", error);
          } finally {
            stats.activeRuns--;
          }
        }
      }
    });
  } catch (error) {
    console.warn("[agent] Failed to connect to IPC bus:", error);
  }

  // Create HTTP server with health endpoint
  const httpServer = Bun.serve({
    port: config.port,
    hostname: config.host,
    async fetch(req) {
      const url = new URL(req.url);

      // Health check endpoint
      if (url.pathname === "/health") {
        return Response.json({
          status: "healthy",
          version: VERSION,
          uptime: Date.now() - stats.startTime,
          provider: config.llmProvider,
          model: config.llmModel,
          activeRuns: stats.activeRuns,
          totalRuns: stats.totalRuns,
        });
      }

      // Ready check
      if (url.pathname === "/ready") {
        const hasApiKey = Boolean(getApiKey(config.llmProvider));
        return Response.json({ ready: hasApiKey, hasApiKey }, { status: hasApiKey ? 200 : 503 });
      }

      // Stats endpoint
      if (url.pathname === "/stats") {
        return Response.json({
          ...stats,
          uptime: Date.now() - stats.startTime,
          tools: toolRegistry.getAll().map((t: RegisteredTool) => t.definition.name),
        });
      }

      // Run endpoint (POST /run)
      if (url.pathname === "/run" && req.method === "POST") {
        // Extract or generate correlation ID
        const correlationId = extractCorrelationId(req.headers) ?? generateCorrelationId();

        return withSpan(
          tracer,
          "agent_run",
          {
            "http.method": "POST",
            "http.path": "/run",
            "correlation.id": correlationId,
            "agent.provider": config.llmProvider,
            "agent.model": config.llmModel,
          },
          async (span) => {
            try {
              const body = (await req.json()) as { message?: string; sessionId?: string };
              if (!body.message) {
                return Response.json(
                  { error: "message is required" },
                  { status: 400, headers: { [CORRELATION_ID_HEADER]: correlationId } }
                );
              }

              const runStart = Date.now();
              stats.totalRuns++;
              stats.activeRuns++;

              try {
                const result = await agent.run({ message: body.message });
                stats.successfulRuns++;
                stats.totalTokensUsed += result.tokenUsage.totalTokens;

                const runTime = Date.now() - runStart;
                totalRunTime += runTime;
                stats.averageRunTimeMs = totalRunTime / stats.totalRuns;

                // Add span attributes for the run
                span.setAttribute("agent.turns", result.turns.length);
                span.setAttribute("agent.tokens.total", result.tokenUsage.totalTokens);
                span.setAttribute("agent.duration_ms", runTime);

                return Response.json(
                  {
                    success: true,
                    response: result.response,
                    turns: result.turns,
                    tokenUsage: result.tokenUsage,
                    runTimeMs: runTime,
                  },
                  { headers: { [CORRELATION_ID_HEADER]: correlationId } }
                );
              } finally {
                stats.activeRuns--;
              }
            } catch (error) {
              stats.failedRuns++;
              return Response.json(
                { error: error instanceof Error ? error.message : "Run failed" },
                { status: 500, headers: { [CORRELATION_ID_HEADER]: correlationId } }
              );
            }
          }
        );
      }

      // Tools endpoint
      if (url.pathname === "/tools") {
        return Response.json({
          tools: toolRegistry.getAll().map((t: RegisteredTool) => ({
            name: t.definition.name,
            description: t.definition.description,
            parameters: t.definition.parameters,
          })),
        });
      }

      // Prometheus metrics endpoint
      if (url.pathname === "/metrics") {
        return metrics.getMetrics().then(
          (metricsOutput) =>
            new Response(metricsOutput, {
              headers: { "Content-Type": metrics.getContentType() },
            })
        );
      }

      // Root endpoint
      if (url.pathname === "/") {
        return Response.json({
          service: "agent",
          version: VERSION,
          provider: config.llmProvider,
          model: config.llmModel,
          endpoints: ["/health", "/ready", "/stats", "/run", "/tools", "/metrics"],
        });
      }

      return new Response("Not Found", { status: 404 });
    },
  });

  console.log(`[agent] HTTP server listening on http://${config.host}:${config.port}`);
  console.log(`[agent] Startup completed in ${Date.now() - serviceStartTime}ms`);

  // Graceful shutdown handler
  async function shutdown(): Promise<void> {
    console.log("[agent] Shutting down...");

    // Stop accepting new requests
    httpServer.stop();

    // Wait for active runs to complete (with timeout)
    const shutdownStart = Date.now();
    const maxWait = 30000; // 30 seconds
    while (stats.activeRuns > 0 && Date.now() - shutdownStart < maxWait) {
      console.log(`[agent] Waiting for ${stats.activeRuns} active runs...`);
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }

    if (stats.activeRuns > 0) {
      console.warn(`[agent] Forcing shutdown with ${stats.activeRuns} active runs`);
    }

    if (busClient) {
      await busClient.disconnect();
    }

    console.log("[agent] Shutdown complete");
  }

  // Register signal handlers
  process.on("SIGTERM", async () => {
    await shutdown();
    process.exit(0);
  });

  process.on("SIGINT", async () => {
    await shutdown();
    process.exit(0);
  });

  return {
    agent,
    busClient,
    httpServer,
    shutdown,
  };
}
