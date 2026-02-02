/**
 * @artemis/gateway
 *
 * Security Gateway service.
 * Handles authentication, rate limiting, content scanning, PII stripping, and request validation.
 *
 * Security Pipeline:
 * 1. Request Validation - Schema validation with Zod
 * 2. Rate Limiting - Token bucket with per-user/channel limits
 * 3. Content Scanning - Prompt injection, jailbreak, malicious pattern detection
 * 4. PII Stripping - Detect and redact sensitive information
 * 5. Policy Enforcement - Custom security policies
 */

import { type BusClient, createClient } from "@artemis/bus";
import { createGatewayMetrics } from "@artemis/core/metrics";
import {
  CORRELATION_ID_HEADER,
  createTracer,
  extractCorrelationId,
  generateCorrelationId,
  withSpan,
} from "@artemis/core/tracing";
import { EVENT_TYPES, createEventStore } from "@artemis/event-store";
import { type Gateway, createGateway } from "./gateway.js";
import type { GatewayConfig, GatewayRequest } from "./types.js";

export const VERSION = "0.1.0";

// Types
export type {
  GatewayRequest,
  GatewayResponse,
  GatewayConfig,
  GatewayEvent,
  GatewayEventHandler,
  GatewayEventType,
  SecurityViolation,
  ViolationType,
  SecurityPolicy,
  SecurityRule,
  RateLimitConfig,
  RateLimitEntry,
  ContentScanResult,
  ContentCategory,
  PIIStripConfig,
  MLScannerConfig,
} from "./types.js";

export { GatewayRequestSchema, DEFAULT_GATEWAY_CONFIG } from "./types.js";

// Rate Limiter
export type { RateLimiter, RateLimitResult, RateLimitStatus } from "./rate-limiter.js";
export { createRateLimiter } from "./rate-limiter.js";

// Content Scanner
export type { ContentScanner, PatternEntry } from "./content-scanner.js";
export { createContentScanner } from "./content-scanner.js";

// ML-based Content Scanner
export type {
  MLContentScanner,
  EmbeddingScannerConfig,
  MLScannerStats,
  TransformerScanner,
  ThreatPattern,
  ThreatMatch,
  EmbeddingFunction,
  BatchEmbeddingFunction,
  CombinedScannerOptions,
} from "./ml-scanner.js";
export {
  createMLScanner,
  createMLContentScanner,
  createCombinedScanner,
  BUILTIN_THREAT_EXAMPLES,
} from "./ml-scanner.js";

// PII Stripper
export type {
  PIIStripper,
  PIIStripResult,
  PIIStripperOptions,
  PIIMatch,
  PIIType,
} from "./pii-stripper.js";
export { createPIIStripper, stripPII, containsPII } from "./pii-stripper.js";

// Request Validator
export type { RequestValidator, ValidationResult } from "./validator.js";
export { createRequestValidator } from "./validator.js";

// Gateway
export type { Gateway, GatewayStats } from "./gateway.js";
export { createGateway } from "./gateway.js";

/**
 * Service configuration from environment
 */
export interface GatewayServiceConfig {
  port: number;
  host: string;
  busSocketPath: string;
  logLevel: string;
  rateLimitWindowMs: number;
  rateLimitMaxRequests: number;
  contentScanEnabled: boolean;
  contentScanThreshold: number;
  piiStripEnabled: boolean;
  piiBlockOnDetect: boolean;
}

function getServiceConfig(): GatewayServiceConfig {
  return {
    port: Number.parseInt(process.env.PORT ?? "3001", 10),
    host: process.env.HOST ?? "0.0.0.0",
    busSocketPath: process.env.BUS_SOCKET_PATH ?? "/tmp/artemis.sock",
    logLevel: process.env.LOG_LEVEL ?? "info",
    rateLimitWindowMs: Number.parseInt(process.env.RATE_LIMIT_WINDOW_MS ?? "60000", 10),
    rateLimitMaxRequests: Number.parseInt(process.env.RATE_LIMIT_MAX_REQUESTS ?? "30", 10),
    contentScanEnabled: process.env.CONTENT_SCAN_ENABLED !== "false",
    contentScanThreshold: Number.parseFloat(process.env.CONTENT_SCAN_THRESHOLD ?? "0.8"),
    piiStripEnabled: process.env.PII_STRIP_ENABLED !== "false",
    piiBlockOnDetect: process.env.PII_BLOCK_ON_DETECT === "true",
  };
}

export interface GatewayService {
  gateway: Gateway;
  busClient: BusClient | null;
  httpServer: ReturnType<typeof Bun.serve>;
  shutdown(): Promise<void>;
}

/**
 * Start the Gateway service with HTTP server and IPC bus
 */
export async function startGateway(): Promise<GatewayService> {
  const config = getServiceConfig();
  const startTime = Date.now();
  const auditDbPath = process.env.ARTEMIS_AUDIT_DB ?? "data/audit.db";

  console.log(`[gateway] Starting Security Gateway v${VERSION}...`);
  console.log(`[gateway] Port: ${config.port}, Bus: ${config.busSocketPath}`);

  // Create metrics instance
  const metrics = createGatewayMetrics();

  const eventStore = createEventStore({ dbPath: auditDbPath });

  async function appendAuditEvent(input: {
    type: string;
    actor: string;
    payload?: unknown;
  }): Promise<void> {
    try {
      await eventStore.append(input);
    } catch (error) {
      console.warn("[gateway] Failed to append audit event:", error);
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
  const tracer = createTracer("gateway", tracingConfig);

  // Create gateway configuration
  const gatewayConfig: Partial<GatewayConfig> = {
    defaultRateLimit: {
      windowMs: config.rateLimitWindowMs,
      maxRequests: config.rateLimitMaxRequests,
    },
    enableContentScan: config.contentScanEnabled,
    contentScanThreshold: config.contentScanThreshold,
    enablePIIStrip: config.piiStripEnabled,
    piiConfig: {
      blockOnPII: config.piiBlockOnDetect,
      logDetections: true,
    },
  };

  // Create gateway instance
  const gateway = createGateway(gatewayConfig);

  // Subscribe to gateway events for metrics
  gateway.onEvent(async (event) => {
    switch (event.type) {
      case "request_received": {
        const channel = (event.channel as string) ?? "unknown";
        metrics.requestsTotal.inc({ method: "POST", path: "/scan", status: "received" });
        metrics.messagesProcessed.inc({ channel, direction: "inbound", status: "received" });
        break;
      }
      case "request_allowed": {
        const channel = (event.channel as string) ?? "unknown";
        metrics.messagesProcessed.inc({ channel, direction: "outbound", status: "allowed" });
        break;
      }
      case "request_blocked": {
        const channel = (event.channel as string) ?? "unknown";
        const violationType = (event.data?.violationType as string) ?? "unknown";
        const severity = (event.data?.severity as string) ?? "unknown";
        metrics.messagesProcessed.inc({ channel, direction: "outbound", status: "blocked" });
        metrics.securityBlocks.inc({ violation_type: violationType, severity });
        await appendAuditEvent({
          type: EVENT_TYPES.SECURITY_VIOLATION,
          actor: "gateway",
          payload: {
            requestId: event.requestId,
            userId: event.userId,
            channel: event.channel,
            violationType,
            severity,
            data: event.data,
          },
        });
        break;
      }
      case "rate_limit_hit": {
        const channel = (event.channel as string) ?? "unknown";
        const userId = event.userId ?? "unknown";
        metrics.rateLimitHits.inc({ channel, user_id: userId });
        await appendAuditEvent({
          type: EVENT_TYPES.RATE_LIMIT_HIT,
          actor: "gateway",
          payload: {
            requestId: event.requestId,
            userId: event.userId,
            channel: event.channel,
          },
        });
        break;
      }
      case "violation_detected": {
        const violationType = (event.data?.type as string) ?? "unknown";
        const severity = (event.data?.severity as string) ?? "unknown";
        metrics.securityBlocks.inc({ violation_type: violationType, severity });
        break;
      }
      case "scan_complete": {
        const scanTime = (event.data?.durationMs as number) ?? 0;
        metrics.mlScanTime.observe({ model: "pattern" }, scanTime / 1000);
        const violationType = (event.data?.violationType as string) ?? "";
        if (violationType.toLowerCase().includes("injection")) {
          await appendAuditEvent({
            type: EVENT_TYPES.INJECTION_DETECTED,
            actor: "gateway",
            payload: {
              requestId: event.requestId,
              userId: event.userId,
              channel: event.channel,
              violationType,
              scan: event.data,
            },
          });
        }
        break;
      }
      case "pii_stripped": {
        const piiType = (event.data?.type as string) ?? "unknown";
        const count = (event.data?.count as number) ?? 1;
        for (let i = 0; i < count; i++) {
          metrics.piiStripped.inc({ type: piiType });
        }
        break;
      }
      case "error": {
        const errorCode = (event.data?.code as string) ?? "unknown";
        metrics.errorsTotal.inc({ type: "gateway_error", code: errorCode });
        break;
      }
    }
  });

  // Connect to IPC bus
  let busClient: BusClient | null = null;
  try {
    busClient = createClient({
      socketPath: config.busSocketPath,
      clientId: "gateway",
      reconnect: true,
      reconnectDelayMs: 1000,
    });
    await busClient.connect();
    console.log(`[gateway] Connected to IPC bus at ${config.busSocketPath}`);

    // Handle scan requests from orchestrator
    busClient.onMessage(async (message) => {
      if (message.type === "command" && message.payload) {
        const payload = message.payload as { action?: string; request?: GatewayRequest };
        if (payload.action === "scan" && payload.request) {
          const result = await gateway.process(payload.request);
          // Send response back (would need proper response routing)
          console.log("[gateway] Processed scan request:", result.status);
        }
      }
    });
  } catch (error) {
    console.warn("[gateway] Failed to connect to IPC bus:", error);
  }

  // Create HTTP server with health endpoint
  const httpServer = Bun.serve({
    port: config.port,
    hostname: config.host,
    async fetch(req) {
      const url = new URL(req.url);

      // Health check endpoint
      if (url.pathname === "/health") {
        const stats = gateway.getStats();
        return Response.json({
          status: "healthy",
          version: VERSION,
          uptime: Date.now() - stats.startTime,
          totalRequests: stats.totalRequests,
          allowedRequests: stats.allowedRequests,
          blockedRequests: stats.blockedRequests,
          rateLimitedRequests: stats.rateLimitedRequests,
        });
      }

      // Ready check
      if (url.pathname === "/ready") {
        return Response.json({ ready: true });
      }

      // Stats endpoint
      if (url.pathname === "/stats") {
        return Response.json(gateway.getStats());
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

      // Scan endpoint (POST /scan)
      if (url.pathname === "/scan" && req.method === "POST") {
        // Extract or generate correlation ID
        const correlationId = extractCorrelationId(req.headers) ?? generateCorrelationId();

        return withSpan(
          tracer,
          "scan_request",
          { "http.method": "POST", "http.path": "/scan", "correlation.id": correlationId },
          async () => {
            try {
              const body = await req.json();
              const result = await gateway.process(body);
              return Response.json(result, {
                headers: { [CORRELATION_ID_HEADER]: correlationId },
              });
            } catch (error) {
              return Response.json(
                { error: error instanceof Error ? error.message : "Invalid request" },
                { status: 400, headers: { [CORRELATION_ID_HEADER]: correlationId } }
              );
            }
          }
        );
      }

      // Root endpoint
      if (url.pathname === "/") {
        return Response.json({
          service: "gateway",
          version: VERSION,
          endpoints: ["/health", "/ready", "/stats", "/metrics", "/scan"],
        });
      }

      return new Response("Not Found", { status: 404 });
    },
  });

  console.log(`[gateway] HTTP server listening on http://${config.host}:${config.port}`);
  console.log(`[gateway] Startup completed in ${Date.now() - startTime}ms`);

  // Graceful shutdown handler
  async function shutdown(): Promise<void> {
    console.log("[gateway] Shutting down...");

    httpServer.stop();

    if (busClient) {
      await busClient.disconnect();
    }

    await gateway.shutdown();

    eventStore.close();

    console.log("[gateway] Shutdown complete");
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
    gateway,
    busClient,
    httpServer,
    shutdown,
  };
}
