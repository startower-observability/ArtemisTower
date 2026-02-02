/**
 * Hash chain verification for tamper detection
 */

import type { Database } from "bun:sqlite";
import type { AuditEvent } from "./types.js";

export interface ChainVerificationResult {
  valid: boolean;
  totalEvents: number;
  verifiedEvents: number;
  brokenAt?: {
    eventId: string;
    expectedHash: string;
    actualHash: string;
  };
}

/**
 * Compute SHA-256 hash of event data
 */
export async function computeEventHash(event: Omit<AuditEvent, "hash">): Promise<string> {
  const data = JSON.stringify({
    id: event.id,
    timestamp: event.timestamp,
    type: event.type,
    actor: event.actor,
    payload: event.payload,
    previousHash: event.previousHash,
  });

  const encoder = new TextEncoder();
  const dataBuffer = encoder.encode(data);
  const hashBuffer = await crypto.subtle.digest("SHA-256", dataBuffer);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Verify the integrity of the event chain
 */
export async function verifyChain(db: Database): Promise<ChainVerificationResult> {
  const events = db
    .query<AuditEvent, []>(
      "SELECT id, timestamp, type, actor, payload, previousHash, hash FROM events ORDER BY timestamp ASC"
    )
    .all();

  if (events.length === 0) {
    return { valid: true, totalEvents: 0, verifiedEvents: 0 };
  }

  let previousHash = "";

  for (let i = 0; i < events.length; i++) {
    const event = events[i];
    if (!event) continue;

    // Parse payload if it's a string
    const payload = typeof event.payload === "string" ? JSON.parse(event.payload) : event.payload;

    // Verify previousHash matches
    if (event.previousHash !== previousHash) {
      return {
        valid: false,
        totalEvents: events.length,
        verifiedEvents: i,
        brokenAt: {
          eventId: event.id,
          expectedHash: previousHash,
          actualHash: event.previousHash,
        },
      };
    }

    // Compute expected hash
    const expectedHash = await computeEventHash({
      id: event.id,
      timestamp: event.timestamp,
      type: event.type,
      actor: event.actor,
      payload,
      previousHash: event.previousHash,
    });

    // Verify hash matches
    if (event.hash !== expectedHash) {
      return {
        valid: false,
        totalEvents: events.length,
        verifiedEvents: i,
        brokenAt: {
          eventId: event.id,
          expectedHash,
          actualHash: event.hash,
        },
      };
    }

    previousHash = event.hash;
  }

  return {
    valid: true,
    totalEvents: events.length,
    verifiedEvents: events.length,
  };
}
