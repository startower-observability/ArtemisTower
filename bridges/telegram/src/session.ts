/**
 * @artemis/bridge-telegram - Session Manager
 *
 * Manages Telegram user sessions and conversation state.
 */

import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

export interface TelegramSession {
  odataUri: number;
  odataName: string | null;
  chatId: number;
  chatType: string;
  chatTitle: string | null;
  sessionId: string;
  createdAt: number;
  lastActiveAt: number;
  messageCount: number;
  metadata: Record<string, unknown>;
}

export interface SessionStore {
  sessions: Record<string, TelegramSession>;
  lastUpdated: number;
}

export interface TelegramSessionManager {
  /**
   * Get or create a session for a user in a chat
   */
  getOrCreateSession(
    userId: number,
    username: string | null,
    chatId: number,
    chatType: string,
    chatTitle: string | null
  ): TelegramSession;

  /**
   * Get a session by session ID
   */
  getSession(sessionId: string): TelegramSession | undefined;

  /**
   * Get session by user and chat
   */
  getSessionByUserChat(userId: number, chatId: number): TelegramSession | undefined;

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
  getActiveSessions(): TelegramSession[];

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
  sessionTimeoutMs?: number;
}

/**
 * Create a session manager instance
 */
export function createSessionManager(options: SessionManagerOptions): TelegramSessionManager {
  const { dataDir, sessionTimeoutMs = 30 * 60 * 1000 } = options;
  const sessionsFile = join(dataDir, "sessions.json");

  // In-memory session storage
  const sessions = new Map<string, TelegramSession>();
  const userChatIndex = new Map<string, string>(); // "userId:chatId" -> sessionId

  function generateSessionId(): string {
    return `telegram-${Date.now()}-${Math.random().toString(36).slice(2, 11)}`;
  }

  function getUserChatKey(userId: number, chatId: number): string {
    return `${userId}:${chatId}`;
  }

  return {
    getOrCreateSession(
      userId: number,
      username: string | null,
      chatId: number,
      chatType: string,
      chatTitle: string | null
    ): TelegramSession {
      const key = getUserChatKey(userId, chatId);
      const existingSessionId = userChatIndex.get(key);

      if (existingSessionId) {
        const existing = sessions.get(existingSessionId);
        if (existing) {
          const now = Date.now();
          if (now - existing.lastActiveAt < sessionTimeoutMs) {
            existing.lastActiveAt = now;
            return existing;
          }
          // Session timed out, remove it
          sessions.delete(existingSessionId);
          userChatIndex.delete(key);
        }
      }

      // Create new session
      const now = Date.now();
      const sessionId = generateSessionId();
      const session: TelegramSession = {
        odataUri: userId,
        odataName: username,
        chatId,
        chatType,
        chatTitle,
        sessionId,
        createdAt: now,
        lastActiveAt: now,
        messageCount: 0,
        metadata: {},
      };

      sessions.set(sessionId, session);
      userChatIndex.set(key, sessionId);

      return session;
    },

    getSession(sessionId: string): TelegramSession | undefined {
      return sessions.get(sessionId);
    },

    getSessionByUserChat(userId: number, chatId: number): TelegramSession | undefined {
      const key = getUserChatKey(userId, chatId);
      const sessionId = userChatIndex.get(key);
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
        const key = getUserChatKey(session.odataUri, session.chatId);
        userChatIndex.delete(key);
        sessions.delete(sessionId);
      }
    },

    getActiveSessions(): TelegramSession[] {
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

        sessions.clear();
        userChatIndex.clear();

        const now = Date.now();
        for (const [sessionId, session] of Object.entries(store.sessions)) {
          if (now - session.lastActiveAt >= sessionTimeoutMs) {
            continue;
          }

          sessions.set(sessionId, session);
          const key = getUserChatKey(session.odataUri, session.chatId);
          userChatIndex.set(key, sessionId);
        }
      } catch {
        // Ignore parse errors, start fresh
      }
    },

    clear(): void {
      sessions.clear();
      userChatIndex.clear();
    },
  };
}
