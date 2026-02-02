/**
 * @artemis/gateway - Types
 *
 * Security Gateway type definitions.
 */

import type { Channel } from "@artemis/core";
import { z } from "zod";

// Local type alias for user IDs
export type UserId = string;

// Extended channel type (includes "web" for gateway)
export type GatewayChannel = Channel | "web";

// Gateway request schema
export const GatewayRequestSchema = z.object({
  id: z.string().uuid(),
  timestamp: z.number(),
  channel: z.enum(["telegram", "whatsapp", "discord", "cli", "web"]),
  userId: z.string(),
  sessionId: z.string().uuid().optional(),
  content: z.string().refine((val) => val.length <= 50000, {
    message: "Content exceeds maximum length of 50000 characters",
  }),
  metadata: z.record(z.string(), z.unknown()).optional(),
});

export type GatewayRequest = z.infer<typeof GatewayRequestSchema>;

// Gateway response
export interface GatewayResponse {
  id: string;
  requestId: string;
  timestamp: number;
  status: "allowed" | "blocked" | "rate_limited" | "error";
  message?: string;
  violations?: SecurityViolation[];
  /** Sanitized content with PII stripped (if enablePIIStrip is true) */
  sanitizedContent?: string;
  /** Whether secrets were redacted */
  secretsRedacted?: boolean;
  /** Summary of PII types detected */
  piiSummary?: Record<string, number>;
}

// Security violation types
export type ViolationType =
  | "rate_limit_exceeded"
  | "content_too_long"
  | "prompt_injection"
  | "malicious_content"
  | "forbidden_pattern"
  | "invalid_request"
  | "unauthorized"
  | "session_expired"
  | "pii_detected";

export interface SecurityViolation {
  type: ViolationType;
  severity: "low" | "medium" | "high" | "critical";
  message: string;
  details?: Record<string, unknown>;
}

// Rate limit configuration
export interface RateLimitConfig {
  windowMs: number; // Time window in milliseconds
  maxRequests: number; // Max requests per window
  maxTokensPerMinute?: number; // Optional token-based limit
  burstLimit?: number; // Allow burst up to this limit
}

// Rate limit entry (per user/channel)
export interface RateLimitEntry {
  tokens: number; // Available tokens
  lastRefill: number; // Last refill timestamp
  requestCount: number; // Requests in current window
  windowStart: number; // Current window start
}

// Content scan result
export interface ContentScanResult {
  safe: boolean;
  score: number; // 0.0 - 1.0, higher = more suspicious
  violations: SecurityViolation[];
  categories: ContentCategory[];
}

export type ContentCategory =
  | "clean"
  | "prompt_injection"
  | "jailbreak_attempt"
  | "code_injection"
  | "data_exfiltration"
  | "system_command"
  | "sensitive_data"
  | "harmful_content";

// Security policy
export interface SecurityPolicy {
  name: string;
  enabled: boolean;
  priority: number; // Lower = higher priority
  channels?: GatewayChannel[]; // Apply to specific channels
  users?: UserId[]; // Apply to specific users
  rules: SecurityRule[];
}

export interface SecurityRule {
  type: "pattern" | "length" | "rate" | "custom";
  action: "block" | "flag" | "log" | "allow";
  config: Record<string, unknown>;
}

// PII stripping configuration
export interface PIIStripConfig {
  /** PII types to detect (default: all) */
  types?: Array<
    | "email"
    | "phone"
    | "ssn"
    | "credit_card"
    | "ip_address"
    | "address"
    | "name"
    | "date_of_birth"
    | "passport"
    | "driver_license"
    | "bank_account"
    | "api_key"
    | "password"
    | "custom"
  >;
  /** Replacement format */
  replacementFormat?: "type" | "asterisk" | "hash" | "redacted";
  /** Minimum confidence to consider a match (0-1) */
  minConfidence?: number;
  /** Block request if PII is detected (default: false, just sanitize) */
  blockOnPII?: boolean;
  /** Log PII detections (originals are NOT logged, only types) */
  logDetections?: boolean;
}

// Gateway configuration
export interface GatewayConfig {
  // Rate limiting
  defaultRateLimit: RateLimitConfig;
  channelRateLimits?: Partial<Record<GatewayChannel, RateLimitConfig>> | undefined;
  userRateLimits?: Map<UserId, RateLimitConfig> | undefined;

  // Content scanning
  enableContentScan: boolean;
  contentScanThreshold: number; // 0.0 - 1.0, block above this score

  // ML-based content scanning
  enableMLScan?: boolean | undefined;
  mlScanConfig?: MLScannerConfig | undefined;

  // PII stripping
  enablePIIStrip: boolean;
  piiConfig?: PIIStripConfig | undefined;

  // Secret redaction
  enableSecretRedaction?: boolean;

  // Policies
  policies: SecurityPolicy[];

  // Logging
  logAllRequests: boolean;
  logViolations: boolean;

  // Timeouts
  requestTimeoutMs: number;
  scanTimeoutMs: number;
}

/**
 * ML Scanner configuration for gateway
 */
export interface MLScannerConfig {
  /** Kill-switch for ML scanning */
  enabled: boolean;
  /** HuggingFace model ID */
  modelId: string;
  /** Execution device */
  device: "cpu" | "wasm";
  /** Whether to use quantized weights */
  quantized: boolean;
  /** Block threshold (0-1, default: 0.85) */
  blockThreshold: number;
  /** Suspicious threshold (0-1, default: 0.5) */
  suspiciousThreshold: number;
  /** Embedding function (optional fallback) */
  embedFunction?: ((text: string) => Promise<number[]>) | undefined;
  /** Batch embedding function for efficiency */
  batchEmbedFunction?: ((texts: string[]) => Promise<number[][]>) | undefined;
  /** Embedding dimension (default: 1536) */
  dimension?: number | undefined;
  /** Default similarity threshold (0-1, default: 0.75) */
  threshold?: number | undefined;
}

// Default configuration
export const DEFAULT_GATEWAY_CONFIG: GatewayConfig = {
  defaultRateLimit: {
    windowMs: 60_000, // 1 minute
    maxRequests: 30, // 30 requests per minute
    burstLimit: 10, // Allow burst of 10
  },
  enableContentScan: true,
  contentScanThreshold: 0.8,
  enableMLScan: false, // Disabled by default (requires ML config)
  enablePIIStrip: true,
  enableSecretRedaction: true,
  piiConfig: {
    replacementFormat: "type",
    minConfidence: 0.7,
    blockOnPII: false,
    logDetections: true,
  },
  policies: [],
  logAllRequests: false,
  logViolations: true,
  requestTimeoutMs: 30_000,
  scanTimeoutMs: 5_000,
};

// Gateway events
export type GatewayEventType =
  | "request_received"
  | "request_allowed"
  | "request_blocked"
  | "rate_limit_hit"
  | "violation_detected"
  | "scan_complete"
  | "pii_stripped"
  | "error";

export interface GatewayEvent {
  type: GatewayEventType;
  timestamp: number;
  requestId?: string;
  userId?: string;
  channel?: GatewayChannel;
  data?: Record<string, unknown>;
}

export type GatewayEventHandler = (event: GatewayEvent) => void | Promise<void>;
