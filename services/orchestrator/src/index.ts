/**
 * @artemis/orchestrator
 *
 * Session Orchestrator service.
 * Manages user sessions with strict isolation, routes messages through
 * security gateway, and coordinates agent execution.
 */

import { type BusServer, createServer } from "@artemis/bus";
import type { Channel, NormalizedMessage } from "@artemis/core";
import { createOrchestratorMetrics } from "@artemis/core/metrics";
import {
  CORRELATION_ID_HEADER,
  createTracer,
  extractCorrelationId,
  generateCorrelationId,
  withSpan,
} from "@artemis/core/tracing";
import { EVENT_TYPES, createEventStore } from "@artemis/event-store";
import { type Orchestrator, createOrchestrator } from "./orchestrator.js";

export const VERSION = "0.1.0";

// Types
export type {
  Session,
  SessionState,
  SessionConfig,
  QueuedMessage,
  ProcessingResult,
  OperationMode,
  ComponentHealth,
  SystemHealth,
  DegradationConfig,
  OrchestratorConfig,
  OrchestratorEvent,
  OrchestratorEventType,
  OrchestratorEventHandler,
  OrchestratorStats,
} from "./types.js";

export { DEFAULT_SESSION_CONFIG, DEFAULT_ORCHESTRATOR_CONFIG } from "./types.js";

// Session Manager
export type { SessionManager, SessionManagerStats } from "./session.js";
export { createSessionManager } from "./session.js";

// Message Router
export type { MessageRouter, MessageHandler, RouterStats, RouterConfig } from "./router.js";
export { createMessageRouter } from "./router.js";

// Orchestrator
export type { Orchestrator } from "./orchestrator.js";
export { createOrchestrator } from "./orchestrator.js";

/**
 * Service configuration from environment
 */
export interface OrchestratorServiceConfig {
  port: number;
  host: string;
  busSocketPath: string;
  logLevel: "silent" | "error" | "warn" | "info" | "debug";
  enableGateway: boolean;
  enableMemory: boolean;
  memoryDbPath: string | undefined;
  agentProvider: "openai" | "anthropic" | "google" | "antigravity";
  agentModel: string;
}

function getServiceConfig(): OrchestratorServiceConfig {
  const logLevelRaw = process.env.LOG_LEVEL ?? "info";
  const validLogLevels = ["silent", "error", "warn", "info", "debug"] as const;
  const logLevel = validLogLevels.includes(logLevelRaw as (typeof validLogLevels)[number])
    ? (logLevelRaw as OrchestratorServiceConfig["logLevel"])
    : "info";

  return {
    port: Number.parseInt(process.env.PORT ?? "3000", 10),
    host: process.env.HOST ?? "0.0.0.0",
    busSocketPath: process.env.BUS_SOCKET_PATH ?? "/tmp/artemis.sock",
    logLevel,
    enableGateway: process.env.ENABLE_GATEWAY !== "false",
    enableMemory: process.env.ENABLE_MEMORY !== "false",
    memoryDbPath: process.env.ARTEMIS_DATA_DIR
      ? `${process.env.ARTEMIS_DATA_DIR}/memory.db`
      : undefined,
    agentProvider: (process.env.DEFAULT_LLM_PROVIDER ??
      "anthropic") as OrchestratorServiceConfig["agentProvider"],
    agentModel: process.env.DEFAULT_LLM_MODEL ?? "claude-sonnet-4-20250514",
  };
}

export interface OrchestratorService {
  orchestrator: Orchestrator;
  busServer: BusServer | null;
  httpServer: ReturnType<typeof Bun.serve>;
  shutdown(): Promise<void>;
}

// Map operation mode to numeric value for gauge
const MODE_VALUES: Record<string, number> = {
  full: 0,
  degraded: 1,
  minimal: 2,
  emergency: 3,
};

/**
 * Start the Orchestrator service with HTTP server and IPC bus
 */
export async function startOrchestrator(): Promise<OrchestratorService> {
  const config = getServiceConfig();
  const startTime = Date.now();
  const auditDbPath = process.env.ARTEMIS_AUDIT_DB ?? "data/audit.db";

  console.log(`[orchestrator] Starting Orchestrator v${VERSION}...`);
  console.log(`[orchestrator] Port: ${config.port}, Bus: ${config.busSocketPath}`);

  // Create metrics instance
  const metrics = createOrchestratorMetrics();

  const eventStore = createEventStore({ dbPath: auditDbPath });

  async function appendAuditEvent(input: {
    type: string;
    actor: string;
    payload?: unknown;
  }): Promise<void> {
    try {
      await eventStore.append(input);
    } catch (error) {
      console.warn("[orchestrator] Failed to append audit event:", error);
    }
  }

  // Initialize tracer
  const tracingConfig: Parameters<typeof createTracer>[1] = {
    serviceVersion: VERSION,
    environment: process.env.NODE_ENV ?? "development",
  };
  if (process.env.OTLP_ENDPOINT) {
    tracingConfig.otlpEndpoint = process.env.OTLP_ENDPOINT;
  }
  const tracer = createTracer("orchestrator", tracingConfig);

  // Create orchestrator instance
  const orchestratorConfig: Parameters<typeof createOrchestrator>[0] = {
    enableGateway: config.enableGateway,
    enableMemory: config.enableMemory,
    busSocketPath: config.busSocketPath,
    logLevel: config.logLevel,
  };
  if (config.memoryDbPath !== undefined) {
    orchestratorConfig.memoryDbPath = config.memoryDbPath;
  }
  const orchestrator = await createOrchestrator(orchestratorConfig);

  // Start orchestrator
  await orchestrator.start();

  // Set initial operation mode
  const initialHealth = orchestrator.getSystemHealth();
  metrics.operationMode.set(MODE_VALUES[initialHealth.mode] ?? 0);

  // Subscribe to orchestrator events for metrics
  orchestrator.onEvent(async (event) => {
    switch (event.type) {
      case "session_created": {
        const channel = (event.data?.channel as string) ?? "unknown";
        metrics.sessionCreated.inc({ channel });
        metrics.activeSessions.inc({ channel });
        await appendAuditEvent({
          type: EVENT_TYPES.SESSION_CREATED,
          actor: "orchestrator",
          payload: {
            sessionId: event.sessionId,
            channel,
            data: event.data,
          },
        });
        break;
      }
      case "session_closed": {
        const channel = (event.data?.channel as string) ?? "unknown";
        const reason = (event.data?.reason as string) ?? "normal";
        metrics.sessionClosed.inc({ channel, reason });
        metrics.activeSessions.dec({ channel });
        await appendAuditEvent({
          type: EVENT_TYPES.SESSION_ENDED,
          actor: "orchestrator",
          payload: {
            sessionId: event.sessionId,
            channel,
            reason,
            data: event.data,
          },
        });
        break;
      }
      case "message_received": {
        const channel = (event.data?.channel as string) ?? "unknown";
        metrics.messagesProcessed.inc({ channel, direction: "inbound", status: "received" });
        break;
      }
      case "message_completed": {
        const channel = (event.data?.channel as string) ?? "unknown";
        const durationMs = (event.data?.durationMs as number) ?? 0;
        metrics.messagesProcessed.inc({ channel, direction: "outbound", status: "success" });
        metrics.processingTime.observe({ channel, type: "message" }, durationMs / 1000);

        // Track token usage if available
        const tokenUsage = event.data?.tokenUsage as
          | { prompt?: number; completion?: number; total?: number }
          | undefined;
        if (tokenUsage) {
          const provider = (event.data?.provider as string) ?? "unknown";
          const model = (event.data?.model as string) ?? "unknown";
          if (tokenUsage.prompt) {
            metrics.tokenUsage.inc({ provider, model, type: "prompt" }, tokenUsage.prompt);
          }
          if (tokenUsage.completion) {
            metrics.tokenUsage.inc({ provider, model, type: "completion" }, tokenUsage.completion);
          }
          metrics.agentCalls.inc({ provider, model, status: "success" });
        }
        break;
      }
      case "message_failed": {
        const channel = (event.data?.channel as string) ?? "unknown";
        metrics.messagesProcessed.inc({ channel, direction: "outbound", status: "failed" });
        metrics.errorsTotal.inc({ type: "message_processing", code: "failed" });
        break;
      }
      case "rate_limited": {
        metrics.errorsTotal.inc({ type: "rate_limit", code: "exceeded" });
        break;
      }
      case "gateway_blocked": {
        const violationType = (event.data?.violationType as string) ?? "unknown";
        metrics.errorsTotal.inc({ type: "gateway_blocked", code: violationType });
        break;
      }
      case "mode_changed": {
        const newMode = (event.data?.mode as string) ?? "full";
        metrics.operationMode.set(MODE_VALUES[newMode] ?? 0);
        await appendAuditEvent({
          type: "orchestrator.mode_changed",
          actor: "orchestrator",
          payload: {
            data: event.data,
          },
        });
        break;
      }
    }
  });

  // Update queue size periodically
  const metricsInterval = setInterval(() => {
    const stats = orchestrator.getStats();
    metrics.queueSize.set({ queue: "messages" }, stats.queueLength);
    metrics.memoryUsage.set({ type: "heap" }, stats.memoryUsage.heapUsed);
    metrics.memoryUsage.set({ type: "rss" }, stats.memoryUsage.rss);
  }, 5000);

  // Create IPC bus server (orchestrator hosts the bus)
  let busServer: BusServer | null = null;
  try {
    busServer = createServer({
      socketPath: config.busSocketPath,
    });
    await busServer.start();
    console.log(`[orchestrator] IPC bus server started at ${config.busSocketPath}`);

    // Handle incoming messages from bridges
    busServer.onMessage(async (message) => {
      if (message.type === "message" && message.payload) {
        const payload = message.payload as { type?: string; message?: NormalizedMessage };
        if (payload.type === "inbound" && payload.message) {
          // Generate or extract correlation ID
          const correlationId =
            (payload.message.metadata?.correlationId as string) ?? generateCorrelationId();
          const messageWithCorrelation = {
            ...payload.message,
            metadata: { ...payload.message.metadata, correlationId },
          };

          await withSpan(
            tracer,
            "process_message",
            {
              "message.id": payload.message.id,
              "message.channel": payload.message.channel,
              "correlation.id": correlationId,
            },
            async () => {
              try {
                const result = await orchestrator.processMessage(messageWithCorrelation);
                if (result.success && result.response) {
                  await orchestrator.sendResponse(result.sessionId, result.response);
                }
              } catch (error) {
                console.error("[orchestrator] Failed to process message:", error);
                throw error;
              }
            }
          );
        }
      }
    });
  } catch (error) {
    console.warn("[orchestrator] IPC bus server failed to start:", error);
  }

  // Create HTTP server with health endpoint
  const httpServer = Bun.serve({
    port: config.port,
    hostname: config.host,
    fetch(req) {
      const url = new URL(req.url);

      // Extract or generate correlation ID for all requests
      const correlationId = extractCorrelationId(req.headers) ?? generateCorrelationId();

      // Health check endpoint
      if (url.pathname === "/health") {
        const stats = orchestrator.getStats();
        const health = orchestrator.getSystemHealth();
        return Response.json(
          {
            status: "healthy",
            mode: health.mode,
            components: health.components,
            version: VERSION,
            uptime: stats.uptime,
            activeSessions: stats.activeSessions,
            totalMessages: stats.totalMessages,
            queueLength: stats.queueLength,
            memoryUsage: stats.memoryUsage,
          },
          { headers: { [CORRELATION_ID_HEADER]: correlationId } }
        );
      }

      // Ready check (for k8s readiness probes)
      if (url.pathname === "/ready") {
        const stats = orchestrator.getStats();
        const isReady = stats.uptime > 0;
        return Response.json(
          { ready: isReady },
          {
            status: isReady ? 200 : 503,
            headers: { [CORRELATION_ID_HEADER]: correlationId },
          }
        );
      }

      // Stats endpoint
      if (url.pathname === "/stats") {
        return Response.json(orchestrator.getStats(), {
          headers: { [CORRELATION_ID_HEADER]: correlationId },
        });
      }

      // Prometheus metrics endpoint
      if (url.pathname === "/metrics") {
        return metrics.getMetrics().then(
          (metricsOutput) =>
            new Response(metricsOutput, {
              headers: {
                "Content-Type": metrics.getContentType(),
                [CORRELATION_ID_HEADER]: correlationId,
              },
            })
        );
      }

      // Message endpoint - process a chat message
      if (url.pathname === "/message" && req.method === "POST") {
        return (async () => {
          try {
            // Extract optional auth token from Authorization header
            const authHeader = req.headers.get("Authorization");
            let authenticatedUserId: string | undefined;

            if (authHeader?.startsWith("Bearer ")) {
              // For now, accept any bearer token and use it as userId
              // In production, this would validate against auth service
              const token = authHeader.slice(7);
              // Simple token format: "user:userId" for now
              if (token.startsWith("user:")) {
                authenticatedUserId = token.slice(5);
              }
            }

            const body = (await req.json()) as {
              message: string;
              userId?: string;
              channel?: string;
              sessionId?: string;
            };

            if (!body.message || typeof body.message !== "string") {
              return Response.json(
                { error: "Missing or invalid 'message' field" },
                { status: 400, headers: { [CORRELATION_ID_HEADER]: correlationId } }
              );
            }

            // Validate and parse channel
            const validChannels: Channel[] = ["whatsapp", "discord", "telegram", "cli"];
            const channelRaw = body.channel ?? "cli";
            const channel: Channel = validChannels.includes(channelRaw as Channel)
              ? (channelRaw as Channel)
              : "cli";

            // Use authenticated userId if available, otherwise fall back to body.userId
            const userId = authenticatedUserId ?? body.userId ?? "anonymous";

            // Generate session ID if not provided
            const sessionId = body.sessionId ?? crypto.randomUUID();

            // Build normalized message
            const normalizedMessage: NormalizedMessage = {
              id: crypto.randomUUID(),
              timestamp: Date.now(),
              channel,
              direction: "inbound",
              session: {
                channelUserId: userId,
                sessionId,
                channelAccountId: "artemis",
              },
              content: {
                type: "text",
                text: body.message,
              },
              metadata: {
                correlationId,
                authenticated: !!authenticatedUserId,
              },
            };

            // Process through orchestrator with tracing
            const result = await withSpan(
              tracer,
              "http_process_message",
              {
                "message.id": normalizedMessage.id,
                "message.channel": normalizedMessage.channel,
                "correlation.id": correlationId,
              },
              async () => orchestrator.processMessage(normalizedMessage)
            );

            if (result.success && result.response) {
              return Response.json(
                {
                  success: true,
                  sessionId: result.sessionId,
                  messageId: result.messageId,
                  response: result.response.content.text,
                  tokenUsage: result.tokenUsage,
                  durationMs: result.durationMs,
                },
                { headers: { [CORRELATION_ID_HEADER]: correlationId } }
              );
            }

            return Response.json(
              {
                success: false,
                sessionId: result.sessionId,
                messageId: result.messageId,
                error: result.error ?? "Processing failed",
                durationMs: result.durationMs,
              },
              { status: 500, headers: { [CORRELATION_ID_HEADER]: correlationId } }
            );
          } catch (error) {
            const errorMessage = error instanceof Error ? error.message : "Unknown error";
            return Response.json(
              { error: errorMessage },
              { status: 500, headers: { [CORRELATION_ID_HEADER]: correlationId } }
            );
          }
        })();
      }

      // Root endpoint
      if (url.pathname === "/") {
        return Response.json({
          service: "orchestrator",
          version: VERSION,
          endpoints: ["/health", "/ready", "/stats", "/metrics", "/message"],
        });
      }

      return new Response("Not Found", { status: 404 });
    },
  });

  console.log(`[orchestrator] HTTP server listening on http://${config.host}:${config.port}`);
  console.log(`[orchestrator] Startup completed in ${Date.now() - startTime}ms`);

  // Graceful shutdown handler
  async function shutdown(): Promise<void> {
    console.log("[orchestrator] Shutting down...");

    // Clear metrics interval
    clearInterval(metricsInterval);

    httpServer.stop();

    if (busServer) {
      await busServer.stop();
    }

    await orchestrator.stop();

    eventStore.close();

    console.log("[orchestrator] Shutdown complete");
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
    orchestrator,
    busServer,
    httpServer,
    shutdown,
  };
}
