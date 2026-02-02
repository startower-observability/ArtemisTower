/**
 * @artemis/orchestrator - Types
 *
 * Type definitions for the Orchestrator service.
 */

import type { Channel, LLMProvider, NormalizedMessage } from "@artemis/core";

// Session state
export type SessionState = "active" | "idle" | "processing" | "error" | "closed";

// Orchestrator operation modes
export type OperationMode = "full" | "degraded" | "minimal" | "emergency";

export interface ComponentHealth {
  name: string;
  status: "healthy" | "degraded" | "down";
  lastCheck: number;
  error?: string;
}

export interface SystemHealth {
  mode: OperationMode;
  components: ComponentHealth[];
  lastTransition: number;
  reason?: string;
}

export interface DegradationConfig {
  // Thresholds for mode transitions
  degradedThreshold: number; // % of components down to enter degraded (default: 0.2)
  minimalThreshold: number; // % of components down to enter minimal (default: 0.5)
  emergencyThreshold: number; // % of components down to enter emergency (default: 0.8)
  // Recovery
  recoveryDelayMs: number; // Delay before upgrading mode (default: 30000)
  healthCheckIntervalMs: number; // How often to check health (default: 5000)
}

// Session information
export interface Session {
  id: string;
  userId: string;
  channel: Channel;
  state: SessionState;
  createdAt: number;
  lastActiveAt: number;
  messageCount: number;
  metadata: Record<string, unknown>;
}

// Session configuration
export interface SessionConfig {
  // Timeouts
  idleTimeoutMs: number; // Close session after idle time
  maxDurationMs: number; // Maximum session duration
  processingTimeoutMs: number; // Timeout for processing a message

  // Limits
  maxMessagesPerSession: number;
  maxConcurrentSessions: number;
  maxSessionsPerUser: number;

  // Agent configuration
  agentId: string;
  agentModel: string;
  agentProvider: LLMProvider;
}

// Default session configuration
export const DEFAULT_SESSION_CONFIG: SessionConfig = {
  idleTimeoutMs: 30 * 60 * 1000, // 30 minutes
  maxDurationMs: 24 * 60 * 60 * 1000, // 24 hours
  processingTimeoutMs: 120 * 1000, // 2 minutes
  maxMessagesPerSession: 1000,
  maxConcurrentSessions: 100,
  maxSessionsPerUser: 5,
  agentId: "default",
  agentModel: "gpt-4o",
  agentProvider: "openai",
};

// Message queue item
export interface QueuedMessage {
  id: string;
  sessionId: string;
  message: NormalizedMessage;
  priority: number;
  queuedAt: number;
  attempts: number;
  maxAttempts: number;
}

// Processing result
export interface ProcessingResult {
  success: boolean;
  sessionId: string;
  messageId: string;
  response?: NormalizedMessage;
  error?: string;
  allowed?: boolean;
  blocked?: boolean;
  reason?: string;
  durationMs: number;
  tokenUsage?: {
    prompt: number;
    completion: number;
    total: number;
  };
}

// Orchestrator events
export type OrchestratorEventType =
  | "session_created"
  | "session_closed"
  | "session_error"
  | "message_received"
  | "message_queued"
  | "message_processing"
  | "message_completed"
  | "message_failed"
  | "rate_limited"
  | "gateway_blocked"
  | "mode_changed";

export interface OrchestratorEvent {
  type: OrchestratorEventType;
  timestamp: number;
  sessionId?: string;
  messageId?: string;
  data?: Record<string, unknown>;
}

export type OrchestratorEventHandler = (event: OrchestratorEvent) => void | Promise<void>;

// Orchestrator configuration
export interface OrchestratorConfig {
  // Bus configuration
  busSocketPath: string;

  // Session defaults
  session: SessionConfig;

  // Gateway integration
  enableGateway: boolean;
  gatewayConfig?: {
    contentScanThreshold: number;
    rateLimitPerMinute: number;
  };

  // Memory integration
  enableMemory: boolean;
  memoryDbPath?: string;

  // Degradation configuration
  degradationConfig: DegradationConfig;

  // Logging
  logLevel: "silent" | "error" | "warn" | "info" | "debug";
}

// Default orchestrator configuration
export const DEFAULT_ORCHESTRATOR_CONFIG: OrchestratorConfig = {
  busSocketPath: "/tmp/artemis-bus.sock",
  session: DEFAULT_SESSION_CONFIG,
  enableGateway: true,
  gatewayConfig: {
    contentScanThreshold: 0.8,
    rateLimitPerMinute: 30,
  },
  enableMemory: true,
  memoryDbPath: "./data/memory.db",
  degradationConfig: {
    degradedThreshold: 0.2,
    minimalThreshold: 0.5,
    emergencyThreshold: 0.8,
    recoveryDelayMs: 30_000,
    healthCheckIntervalMs: 5_000,
  },
  logLevel: "info",
};

// Orchestrator statistics
export interface OrchestratorStats {
  uptime: number;
  activeSessions: number;
  totalSessions: number;
  totalMessages: number;
  messagesProcessed: number;
  messagesFailed: number;
  averageProcessingTimeMs: number;
  queueLength: number;
  memoryUsage: {
    heapUsed: number;
    heapTotal: number;
    rss: number;
  };
}
