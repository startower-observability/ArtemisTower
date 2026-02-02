/**
 * @artemis/core - Prometheus Metrics
 *
 * Provides standardized metrics collection for all ArtemisTower services.
 * Uses prom-client for Prometheus-compatible metrics export.
 */

import {
  Counter,
  Gauge,
  Histogram,
  Registry,
  collectDefaultMetrics,
  register as globalRegister,
} from "prom-client";

export interface MetricsConfig {
  prefix?: string;
  defaultLabels?: Record<string, string>;
  collectDefaultMetrics?: boolean;
  defaultMetricsInterval?: number;
}

export interface ServiceMetrics {
  // Counters
  requestsTotal: Counter<string>;
  errorsTotal: Counter<string>;
  messagesProcessed: Counter<string>;

  // Gauges
  activeConnections: Gauge<string>;
  queueSize: Gauge<string>;
  memoryUsage: Gauge<string>;

  // Histograms
  requestDuration: Histogram<string>;
  processingTime: Histogram<string>;

  // Registry
  registry: Registry;

  // Methods
  getMetrics(): Promise<string>;
  getContentType(): string;
  reset(): void;
}

const DEFAULT_BUCKETS = [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10];

/**
 * Create a metrics instance for a service
 */
export function createServiceMetrics(
  serviceName: string,
  config: MetricsConfig = {}
): ServiceMetrics {
  const prefix = config.prefix ?? "artemis";
  const registry = new Registry();

  // Set default labels
  if (config.defaultLabels) {
    registry.setDefaultLabels(config.defaultLabels);
  }
  registry.setDefaultLabels({ service: serviceName });

  // Collect default Node.js metrics if enabled
  if (config.collectDefaultMetrics !== false) {
    collectDefaultMetrics({
      register: registry,
      prefix: `${prefix}_`,
      gcDurationBuckets: [0.001, 0.01, 0.1, 1, 2, 5],
    });
  }

  // Counters
  const requestsTotal = new Counter({
    name: `${prefix}_requests_total`,
    help: "Total number of requests received",
    labelNames: ["method", "path", "status"],
    registers: [registry],
  });

  const errorsTotal = new Counter({
    name: `${prefix}_errors_total`,
    help: "Total number of errors",
    labelNames: ["type", "code"],
    registers: [registry],
  });

  const messagesProcessed = new Counter({
    name: `${prefix}_messages_processed_total`,
    help: "Total number of messages processed",
    labelNames: ["channel", "direction", "status"],
    registers: [registry],
  });

  // Gauges
  const activeConnections = new Gauge({
    name: `${prefix}_active_connections`,
    help: "Number of currently active connections",
    labelNames: ["type"],
    registers: [registry],
  });

  const queueSize = new Gauge({
    name: `${prefix}_queue_size`,
    help: "Current size of message queue",
    labelNames: ["queue"],
    registers: [registry],
  });

  const memoryUsage = new Gauge({
    name: `${prefix}_memory_usage_bytes`,
    help: "Memory usage in bytes",
    labelNames: ["type"],
    registers: [registry],
  });

  // Histograms
  const requestDuration = new Histogram({
    name: `${prefix}_request_duration_seconds`,
    help: "Request duration in seconds",
    labelNames: ["method", "path", "status"],
    buckets: DEFAULT_BUCKETS,
    registers: [registry],
  });

  const processingTime = new Histogram({
    name: `${prefix}_processing_time_seconds`,
    help: "Message processing time in seconds",
    labelNames: ["channel", "type"],
    buckets: DEFAULT_BUCKETS,
    registers: [registry],
  });

  return {
    requestsTotal,
    errorsTotal,
    messagesProcessed,
    activeConnections,
    queueSize,
    memoryUsage,
    requestDuration,
    processingTime,
    registry,

    async getMetrics(): Promise<string> {
      return registry.metrics();
    },

    getContentType(): string {
      return registry.contentType;
    },

    reset(): void {
      registry.resetMetrics();
    },
  };
}

// Gateway-specific metrics
export interface GatewayMetrics extends ServiceMetrics {
  rateLimitHits: Counter<string>;
  securityBlocks: Counter<string>;
  piiStripped: Counter<string>;
  mlScanTime: Histogram<string>;
}

export function createGatewayMetrics(config: MetricsConfig = {}): GatewayMetrics {
  const base = createServiceMetrics("gateway", config);
  const prefix = config.prefix ?? "artemis";

  const rateLimitHits = new Counter({
    name: `${prefix}_gateway_rate_limit_hits_total`,
    help: "Total number of rate limit hits",
    labelNames: ["channel", "user_id"],
    registers: [base.registry],
  });

  const securityBlocks = new Counter({
    name: `${prefix}_gateway_security_blocks_total`,
    help: "Total number of security blocks",
    labelNames: ["violation_type", "severity"],
    registers: [base.registry],
  });

  const piiStripped = new Counter({
    name: `${prefix}_gateway_pii_stripped_total`,
    help: "Total number of PII items stripped",
    labelNames: ["type"],
    registers: [base.registry],
  });

  const mlScanTime = new Histogram({
    name: `${prefix}_gateway_ml_scan_seconds`,
    help: "ML content scanning time in seconds",
    labelNames: ["model"],
    buckets: [0.01, 0.05, 0.1, 0.25, 0.5, 1, 2],
    registers: [base.registry],
  });

  return {
    ...base,
    rateLimitHits,
    securityBlocks,
    piiStripped,
    mlScanTime,
  };
}

// Orchestrator-specific metrics
export interface OrchestratorMetrics extends ServiceMetrics {
  activeSessions: Gauge<string>;
  sessionCreated: Counter<string>;
  sessionClosed: Counter<string>;
  agentCalls: Counter<string>;
  tokenUsage: Counter<string>;
  operationMode: Gauge<string>;
}

export function createOrchestratorMetrics(config: MetricsConfig = {}): OrchestratorMetrics {
  const base = createServiceMetrics("orchestrator", config);
  const prefix = config.prefix ?? "artemis";

  const activeSessions = new Gauge({
    name: `${prefix}_orchestrator_active_sessions`,
    help: "Number of active sessions",
    labelNames: ["channel"],
    registers: [base.registry],
  });

  const sessionCreated = new Counter({
    name: `${prefix}_orchestrator_sessions_created_total`,
    help: "Total number of sessions created",
    labelNames: ["channel"],
    registers: [base.registry],
  });

  const sessionClosed = new Counter({
    name: `${prefix}_orchestrator_sessions_closed_total`,
    help: "Total number of sessions closed",
    labelNames: ["channel", "reason"],
    registers: [base.registry],
  });

  const agentCalls = new Counter({
    name: `${prefix}_orchestrator_agent_calls_total`,
    help: "Total number of agent LLM calls",
    labelNames: ["provider", "model", "status"],
    registers: [base.registry],
  });

  const tokenUsage = new Counter({
    name: `${prefix}_orchestrator_token_usage_total`,
    help: "Total token usage",
    labelNames: ["provider", "model", "type"],
    registers: [base.registry],
  });

  const operationMode = new Gauge({
    name: `${prefix}_orchestrator_operation_mode`,
    help: "Current operation mode (0=full, 1=degraded, 2=minimal, 3=emergency)",
    registers: [base.registry],
  });

  return {
    ...base,
    activeSessions,
    sessionCreated,
    sessionClosed,
    agentCalls,
    tokenUsage,
    operationMode,
  };
}

// Agent-specific metrics
export interface AgentMetrics extends ServiceMetrics {
  toolExecutions: Counter<string>;
  toolDuration: Histogram<string>;
  llmLatency: Histogram<string>;
  contextTokens: Histogram<string>;
}

export function createAgentMetrics(config: MetricsConfig = {}): AgentMetrics {
  const base = createServiceMetrics("agent", config);
  const prefix = config.prefix ?? "artemis";

  const toolExecutions = new Counter({
    name: `${prefix}_agent_tool_executions_total`,
    help: "Total number of tool executions",
    labelNames: ["tool", "status"],
    registers: [base.registry],
  });

  const toolDuration = new Histogram({
    name: `${prefix}_agent_tool_duration_seconds`,
    help: "Tool execution duration in seconds",
    labelNames: ["tool"],
    buckets: [0.1, 0.5, 1, 2, 5, 10, 30, 60],
    registers: [base.registry],
  });

  const llmLatency = new Histogram({
    name: `${prefix}_agent_llm_latency_seconds`,
    help: "LLM API call latency in seconds",
    labelNames: ["provider", "model"],
    buckets: [0.5, 1, 2, 5, 10, 20, 30, 60],
    registers: [base.registry],
  });

  const contextTokens = new Histogram({
    name: `${prefix}_agent_context_tokens`,
    help: "Number of tokens in context",
    labelNames: ["type"],
    buckets: [100, 500, 1000, 2000, 4000, 8000, 16000, 32000],
    registers: [base.registry],
  });

  return {
    ...base,
    toolExecutions,
    toolDuration,
    llmLatency,
    contextTokens,
  };
}

// Bridge-specific metrics
export interface BridgeMetrics extends ServiceMetrics {
  messagesReceived: Counter<string>;
  messagesSent: Counter<string>;
  connectionStatus: Gauge<string>;
  reconnects: Counter<string>;
}

export function createBridgeMetrics(bridgeName: string, config: MetricsConfig = {}): BridgeMetrics {
  const base = createServiceMetrics(`bridge_${bridgeName}`, config);
  const prefix = config.prefix ?? "artemis";

  const messagesReceived = new Counter({
    name: `${prefix}_bridge_${bridgeName}_messages_received_total`,
    help: "Total messages received from platform",
    labelNames: ["type"],
    registers: [base.registry],
  });

  const messagesSent = new Counter({
    name: `${prefix}_bridge_${bridgeName}_messages_sent_total`,
    help: "Total messages sent to platform",
    labelNames: ["type", "status"],
    registers: [base.registry],
  });

  const connectionStatus = new Gauge({
    name: `${prefix}_bridge_${bridgeName}_connection_status`,
    help: "Connection status (1=connected, 0=disconnected)",
    registers: [base.registry],
  });

  const reconnects = new Counter({
    name: `${prefix}_bridge_${bridgeName}_reconnects_total`,
    help: "Total number of reconnection attempts",
    labelNames: ["reason"],
    registers: [base.registry],
  });

  return {
    ...base,
    messagesReceived,
    messagesSent,
    connectionStatus,
    reconnects,
  };
}

// Export global registry for combining metrics
export { globalRegister };
