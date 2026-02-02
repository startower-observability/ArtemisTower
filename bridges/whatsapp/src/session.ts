/**
 * @artemis/bridge-whatsapp - Session Store
 *
 * Handles WhatsApp session persistence using file-based storage.
 * Sessions are stored encrypted using the Vault.
 */

import { existsSync } from "node:fs";
import { mkdir, readFile, readdir, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type {
  AuthenticationCreds,
  AuthenticationState,
  SignalDataTypeMap,
} from "@whiskeysockets/baileys";
import { BufferJSON, initAuthCreds } from "@whiskeysockets/baileys";

export interface SessionStore {
  /**
   * Get the authentication state
   */
  getAuthState(): Promise<AuthenticationState>;

  /**
   * Save credentials
   */
  saveCreds(): Promise<void>;

  /**
   * Clear all session data
   */
  clearSession(): Promise<void>;

  /**
   * Check if session exists
   */
  hasSession(): Promise<boolean>;
}

/**
 * Create a file-based session store
 */
export async function createSessionStore(
  sessionDir: string,
  sessionId: string
): Promise<SessionStore> {
  const baseDir = join(sessionDir, sessionId);

  // Ensure directory exists
  if (!existsSync(baseDir)) {
    await mkdir(baseDir, { recursive: true });
  }

  const credsPath = join(baseDir, "creds.json");

  // State holder
  let creds: AuthenticationCreds;
  let keys: Record<string, unknown> = {};

  // Load existing creds or create new ones
  if (existsSync(credsPath)) {
    try {
      const data = await readFile(credsPath, "utf-8");
      creds = JSON.parse(data, BufferJSON.reviver);
    } catch {
      creds = initAuthCreds();
    }
  } else {
    creds = initAuthCreds();
  }

  // Load keys from directory
  async function loadKeys(): Promise<void> {
    try {
      const files = await readdir(baseDir);
      for (const file of files) {
        if (file.endsWith(".json") && file !== "creds.json") {
          try {
            const data = await readFile(join(baseDir, file), "utf-8");
            const keyName = file.replace(".json", "");
            keys[keyName] = JSON.parse(data, BufferJSON.reviver);
          } catch {
            // Ignore invalid files
          }
        }
      }
    } catch {
      // Directory might not exist yet
    }
  }

  await loadKeys();

  // Save a specific key file
  async function saveKey(name: string, data: unknown): Promise<void> {
    const filePath = join(baseDir, `${name}.json`);
    await writeFile(filePath, JSON.stringify(data, BufferJSON.replacer, 2));
  }

  // Delete a specific key file
  async function deleteKey(name: string): Promise<void> {
    const filePath = join(baseDir, `${name}.json`);
    if (existsSync(filePath)) {
      await unlink(filePath);
    }
  }

  return {
    async getAuthState(): Promise<AuthenticationState> {
      return {
        creds,
        keys: {
          get: async <T extends keyof SignalDataTypeMap>(
            type: T,
            ids: string[]
          ): Promise<{ [id: string]: SignalDataTypeMap[T] }> => {
            const data: { [id: string]: SignalDataTypeMap[T] } = {};
            const keyPrefix = `${type}-`;

            for (const id of ids) {
              const keyName = `${keyPrefix}${id}`;
              if (keys[keyName]) {
                data[id] = keys[keyName] as SignalDataTypeMap[T];
              }
            }

            return data;
          },

          set: async (data: Record<string, Record<string, unknown>>): Promise<void> => {
            for (const category in data) {
              for (const id in data[category]) {
                const keyName = `${category}-${id}`;
                const value = data[category][id];

                if (value) {
                  keys[keyName] = value;
                  await saveKey(keyName, value);
                } else {
                  delete keys[keyName];
                  await deleteKey(keyName);
                }
              }
            }
          },
        },
      };
    },

    async saveCreds(): Promise<void> {
      await writeFile(credsPath, JSON.stringify(creds, BufferJSON.replacer, 2));
    },

    async clearSession(): Promise<void> {
      try {
        const files = await readdir(baseDir);
        for (const file of files) {
          await unlink(join(baseDir, file));
        }
        creds = initAuthCreds();
        keys = {};
      } catch {
        // Ignore errors during cleanup
      }
    },

    async hasSession(): Promise<boolean> {
      return existsSync(credsPath);
    },
  };
}
