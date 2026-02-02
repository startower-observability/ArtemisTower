/**
 * @artemis/bridge-discord - Session Manager
 *
 * Manages Discord user sessions and conversation state.
 * Unlike WhatsApp, Discord doesn't require persistent auth storage,
 * but we track user conversations for context.
 */

import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

export interface DiscordSession {
  userId: string;
  username: string;
  channelId: string;
  guildId: string | null;
  sessionId: string;
  createdAt: number;
  lastActiveAt: number;
  messageCount: number;
  metadata: Record<string, unknown>;
}

export interface SessionStore {
  sessions: Record<string, DiscordSession>;
  lastUpdated: number;
}

export interface DiscordSessionManager {
  /**
   * Get or create a session for a user in a channel
   */
  getOrCreateSession(
    userId: string,
    username: string,
    channelId: string,
    guildId: string | null
  ): DiscordSession;

  /**
   * Get a session by session ID
   */
  getSession(sessionId: string): DiscordSession | undefined;

  /**
   * Get session by user and channel
   */
  getSessionByUserChannel(userId: string, channelId: string): DiscordSession | undefined;

  /**
   * Update session activity
   */
  touch(sessionId: string): void;

  /**
   * Increment message count
   */
  incrementMessageCount(sessionId: string): void;

  /**
   * Close a session
   */
  closeSession(sessionId: string): void;

  /**
   * Get all active sessions
   */
  getActiveSessions(): DiscordSession[];

  /**
   * Persist sessions to disk
   */
  save(): Promise<void>;

  /**
   * Load sessions from disk
   */
  load(): Promise<void>;

  /**
   * Clear all sessions
   */
  clear(): void;
}

export interface SessionManagerOptions {
  dataDir: string;
  sessionTimeoutMs?: number; // Auto-close after inactivity
}

/**
 * Create a session manager instance
 */
export function createSessionManager(options: SessionManagerOptions): DiscordSessionManager {
  const { dataDir, sessionTimeoutMs = 30 * 60 * 1000 } = options;
  const sessionsFile = join(dataDir, "sessions.json");

  // In-memory session storage
  const sessions = new Map<string, DiscordSession>();
  const userChannelIndex = new Map<string, string>(); // "userId:channelId" -> sessionId

  function generateSessionId(): string {
    return `discord-${Date.now()}-${Math.random().toString(36).slice(2, 11)}`;
  }

  function getUserChannelKey(userId: string, channelId: string): string {
    return `${userId}:${channelId}`;
  }

  return {
    getOrCreateSession(
      userId: string,
      username: string,
      channelId: string,
      guildId: string | null
    ): DiscordSession {
      const key = getUserChannelKey(userId, channelId);
      const existingSessionId = userChannelIndex.get(key);

      if (existingSessionId) {
        const existing = sessions.get(existingSessionId);
        if (existing) {
          // Check if session is still valid (not timed out)
          const now = Date.now();
          if (now - existing.lastActiveAt < sessionTimeoutMs) {
            existing.lastActiveAt = now;
            return existing;
          }
          // Session timed out, remove it
          sessions.delete(existingSessionId);
          userChannelIndex.delete(key);
        }
      }

      // Create new session
      const now = Date.now();
      const sessionId = generateSessionId();
      const session: DiscordSession = {
        userId,
        username,
        channelId,
        guildId,
        sessionId,
        createdAt: now,
        lastActiveAt: now,
        messageCount: 0,
        metadata: {},
      };

      sessions.set(sessionId, session);
      userChannelIndex.set(key, sessionId);

      return session;
    },

    getSession(sessionId: string): DiscordSession | undefined {
      return sessions.get(sessionId);
    },

    getSessionByUserChannel(userId: string, channelId: string): DiscordSession | undefined {
      const key = getUserChannelKey(userId, channelId);
      const sessionId = userChannelIndex.get(key);
      if (!sessionId) return undefined;
      return sessions.get(sessionId);
    },

    touch(sessionId: string): void {
      const session = sessions.get(sessionId);
      if (session) {
        session.lastActiveAt = Date.now();
      }
    },

    incrementMessageCount(sessionId: string): void {
      const session = sessions.get(sessionId);
      if (session) {
        session.messageCount++;
        session.lastActiveAt = Date.now();
      }
    },

    closeSession(sessionId: string): void {
      const session = sessions.get(sessionId);
      if (session) {
        const key = getUserChannelKey(session.userId, session.channelId);
        userChannelIndex.delete(key);
        sessions.delete(sessionId);
      }
    },

    getActiveSessions(): DiscordSession[] {
      const now = Date.now();
      return Array.from(sessions.values()).filter((s) => now - s.lastActiveAt < sessionTimeoutMs);
    },

    async save(): Promise<void> {
      const dir = dirname(sessionsFile);
      if (!existsSync(dir)) {
        await mkdir(dir, { recursive: true });
      }

      const store: SessionStore = {
        sessions: Object.fromEntries(sessions),
        lastUpdated: Date.now(),
      };

      await writeFile(sessionsFile, JSON.stringify(store, null, 2), "utf-8");
    },

    async load(): Promise<void> {
      if (!existsSync(sessionsFile)) {
        return;
      }

      try {
        const content = await readFile(sessionsFile, "utf-8");
        const store: SessionStore = JSON.parse(content);

        // Clear existing
        sessions.clear();
        userChannelIndex.clear();

        // Load sessions
        const now = Date.now();
        for (const [sessionId, session] of Object.entries(store.sessions)) {
          // Skip expired sessions
          if (now - session.lastActiveAt >= sessionTimeoutMs) {
            continue;
          }

          sessions.set(sessionId, session);
          const key = getUserChannelKey(session.userId, session.channelId);
          userChannelIndex.set(key, sessionId);
        }
      } catch {
        // Ignore parse errors, start fresh
      }
    },

    clear(): void {
      sessions.clear();
      userChannelIndex.clear();
    },
  };
}
