/**
 * Event types for the audit log
 */

export const EVENT_TYPES = {
  // System events
  SYSTEM_START: "system.start",
  SYSTEM_STOP: "system.stop",
  SYSTEM_ERROR: "system.error",

  // Auth events
  AUTH_LOGIN: "auth.login",
  AUTH_LOGOUT: "auth.logout",
  AUTH_REFRESH: "auth.refresh",
  AUTH_FAILED: "auth.failed",

  // Message events
  MESSAGE_RECEIVED: "message.received",
  MESSAGE_SENT: "message.sent",
  MESSAGE_FAILED: "message.failed",

  // Agent events
  AGENT_START: "agent.start",
  AGENT_COMPLETE: "agent.complete",
  AGENT_ERROR: "agent.error",

  // Tool events
  TOOL_CALLED: "tool.called",
  TOOL_RESULT: "tool.result",
  TOOL_ERROR: "tool.error",
  TOOL_APPROVED: "tool.approved",
  TOOL_DENIED: "tool.denied",

  // Session events
  SESSION_CREATED: "session.created",
  SESSION_RESUMED: "session.resumed",
  SESSION_ENDED: "session.ended",

  // Config events
  CONFIG_CHANGED: "config.changed",

  // Security events
  SECURITY_VIOLATION: "security.violation",
  RATE_LIMIT_HIT: "security.rate_limit",
  INJECTION_DETECTED: "security.injection_detected",
} as const;

export type EventType = (typeof EVENT_TYPES)[keyof typeof EVENT_TYPES];

export interface AuditEvent {
  /** Unique event ID (UUID v7) */
  id: string;
  /** Unix timestamp in milliseconds */
  timestamp: number;
  /** Event type from EVENT_TYPES */
  type: EventType | string;
  /** Who/what caused this event */
  actor: string;
  /** Event-specific data */
  payload: unknown;
  /** Hash of the previous event (empty string for first event) */
  previousHash: string;
  /** SHA-256 hash of this event (excluding this field) */
  hash: string;
}

export interface EventInput {
  type: EventType | string;
  actor: string;
  payload?: unknown;
}
