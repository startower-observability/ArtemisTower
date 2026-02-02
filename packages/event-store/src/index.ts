/**
 * @artemis/event-store
 *
 * Immutable event store with hash-chain audit log.
 * All events are cryptographically linked for tamper detection.
 */

export { createEventStore, type EventStore, type EventStoreOptions } from "./store.js";
export { type AuditEvent, type EventType, EVENT_TYPES } from "./types.js";
export { verifyChain, type ChainVerificationResult } from "./verify.js";
