/**
 * @artemis/orchestrator - Session Manager
 *
 * Manages user sessions with strict isolation.
 * Each session maintains conversation state and connects to the agent.
 */

import { randomUUID } from "node:crypto";
import type { Channel } from "@artemis/core";
import type {
  OrchestratorEvent,
  OrchestratorEventHandler,
  Session,
  SessionConfig,
  SessionState,
} from "./types.js";
import { DEFAULT_SESSION_CONFIG } from "./types.js";

export interface SessionManager {
  /**
   * Create a new session
   */
  createSession(userId: string, channel: Channel, metadata?: Record<string, unknown>): Session;

  /**
   * Get a session by ID
   */
  getSession(sessionId: string): Session | undefined;

  /**
   * Get session by user and channel
   */
  getSessionByUser(userId: string, channel: Channel): Session | undefined;

  /**
   * Get or create session for user
   */
  getOrCreateSession(userId: string, channel: Channel, metadata?: Record<string, unknown>): Session;

  /**
   * Update session state
   */
  updateState(sessionId: string, state: SessionState): boolean;

  /**
   * Update session activity timestamp
   */
  touch(sessionId: string): boolean;

  /**
   * Increment message count
   */
  incrementMessageCount(sessionId: string): boolean;

  /**
   * Close a session
   */
  closeSession(sessionId: string): boolean;

  /**
   * Get all active sessions
   */
  getActiveSessions(): Session[];

  /**
   * Get sessions for a user
   */
  getUserSessions(userId: string): Session[];

  /**
   * Cleanup idle sessions
   */
  cleanupIdleSessions(): number;

  /**
   * Subscribe to session events
   */
  onEvent(handler: OrchestratorEventHandler): () => void;

  /**
   * Get session statistics
   */
  getStats(): SessionManagerStats;
}

export interface SessionManagerStats {
  activeSessions: number;
  totalCreated: number;
  totalClosed: number;
  sessionsByChannel: Record<string, number>;
}

/**
 * Create a session manager instance
 */
export function createSessionManager(config: Partial<SessionConfig> = {}): SessionManager {
  const fullConfig: SessionConfig = { ...DEFAULT_SESSION_CONFIG, ...config };

  // Session storage
  const sessions = new Map<string, Session>();
  const userSessionIndex = new Map<string, Set<string>>(); // userId -> sessionIds

  // Event handlers
  const eventHandlers = new Set<OrchestratorEventHandler>();

  // Statistics
  const stats = {
    totalCreated: 0,
    totalClosed: 0,
  };

  async function emitEvent(event: OrchestratorEvent): Promise<void> {
    for (const handler of eventHandlers) {
      try {
        await handler(event);
      } catch {
        // Ignore handler errors
      }
    }
  }

  function addToUserIndex(userId: string, sessionId: string): void {
    let userSessions = userSessionIndex.get(userId);
    if (!userSessions) {
      userSessions = new Set();
      userSessionIndex.set(userId, userSessions);
    }
    userSessions.add(sessionId);
  }

  function removeFromUserIndex(userId: string, sessionId: string): void {
    const userSessions = userSessionIndex.get(userId);
    if (userSessions) {
      userSessions.delete(sessionId);
      if (userSessions.size === 0) {
        userSessionIndex.delete(userId);
      }
    }
  }

  return {
    createSession(
      userId: string,
      channel: Channel,
      metadata: Record<string, unknown> = {}
    ): Session {
      // Check max sessions per user
      const userSessions = userSessionIndex.get(userId);
      if (userSessions && userSessions.size >= fullConfig.maxSessionsPerUser) {
        throw new Error(`User ${userId} has reached maximum sessions limit`);
      }

      // Check max concurrent sessions
      const activeSessions = Array.from(sessions.values()).filter(
        (s) => s.state === "active" || s.state === "processing"
      );
      if (activeSessions.length >= fullConfig.maxConcurrentSessions) {
        throw new Error("Maximum concurrent sessions reached");
      }

      const now = Date.now();
      const session: Session = {
        id: randomUUID(),
        userId,
        channel,
        state: "active",
        createdAt: now,
        lastActiveAt: now,
        messageCount: 0,
        metadata,
      };

      sessions.set(session.id, session);
      addToUserIndex(userId, session.id);
      stats.totalCreated++;

      emitEvent({
        type: "session_created",
        timestamp: now,
        sessionId: session.id,
        data: { userId, channel },
      });

      return session;
    },

    getSession(sessionId: string): Session | undefined {
      return sessions.get(sessionId);
    },

    getSessionByUser(userId: string, channel: Channel): Session | undefined {
      const userSessions = userSessionIndex.get(userId);
      if (!userSessions) return undefined;

      for (const sessionId of userSessions) {
        const session = sessions.get(sessionId);
        if (session && session.channel === channel && session.state !== "closed") {
          return session;
        }
      }

      return undefined;
    },

    getOrCreateSession(
      userId: string,
      channel: Channel,
      metadata: Record<string, unknown> = {}
    ): Session {
      const existing = this.getSessionByUser(userId, channel);
      if (existing) {
        this.touch(existing.id);
        return existing;
      }

      return this.createSession(userId, channel, metadata);
    },

    updateState(sessionId: string, state: SessionState): boolean {
      const session = sessions.get(sessionId);
      if (!session) return false;

      session.state = state;
      session.lastActiveAt = Date.now();

      if (state === "error") {
        emitEvent({
          type: "session_error",
          timestamp: Date.now(),
          sessionId,
        });
      }

      return true;
    },

    touch(sessionId: string): boolean {
      const session = sessions.get(sessionId);
      if (!session) return false;

      session.lastActiveAt = Date.now();
      return true;
    },

    incrementMessageCount(sessionId: string): boolean {
      const session = sessions.get(sessionId);
      if (!session) return false;

      session.messageCount++;
      session.lastActiveAt = Date.now();

      // Check max messages limit
      if (session.messageCount >= fullConfig.maxMessagesPerSession) {
        this.closeSession(sessionId);
        return false;
      }

      return true;
    },

    closeSession(sessionId: string): boolean {
      const session = sessions.get(sessionId);
      if (!session) return false;

      session.state = "closed";
      removeFromUserIndex(session.userId, sessionId);
      sessions.delete(sessionId);
      stats.totalClosed++;

      emitEvent({
        type: "session_closed",
        timestamp: Date.now(),
        sessionId,
        data: { messageCount: session.messageCount },
      });

      return true;
    },

    getActiveSessions(): Session[] {
      return Array.from(sessions.values()).filter(
        (s) => s.state === "active" || s.state === "processing" || s.state === "idle"
      );
    },

    getUserSessions(userId: string): Session[] {
      const userSessions = userSessionIndex.get(userId);
      if (!userSessions) return [];

      return Array.from(userSessions)
        .map((id) => sessions.get(id))
        .filter((s): s is Session => s !== undefined);
    },

    cleanupIdleSessions(): number {
      const now = Date.now();
      let closedCount = 0;

      for (const session of sessions.values()) {
        // Check idle timeout
        const idleTime = now - session.lastActiveAt;
        if (idleTime > fullConfig.idleTimeoutMs) {
          this.closeSession(session.id);
          closedCount++;
          continue;
        }

        // Check max duration
        const duration = now - session.createdAt;
        if (duration > fullConfig.maxDurationMs) {
          this.closeSession(session.id);
          closedCount++;
        }
      }

      return closedCount;
    },

    onEvent(handler: OrchestratorEventHandler): () => void {
      eventHandlers.add(handler);
      return () => eventHandlers.delete(handler);
    },

    getStats(): SessionManagerStats {
      const sessionsByChannel: Record<string, number> = {};

      for (const session of sessions.values()) {
        sessionsByChannel[session.channel] = (sessionsByChannel[session.channel] ?? 0) + 1;
      }

      return {
        activeSessions: sessions.size,
        totalCreated: stats.totalCreated,
        totalClosed: stats.totalClosed,
        sessionsByChannel,
      };
    },
  };
}
