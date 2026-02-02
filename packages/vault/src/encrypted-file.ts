/**
 * Encrypted file-based secret storage (fallback when keytar unavailable)
 */

import { existsSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { decryptWithPassword, encryptWithPassword } from "./crypto.js";

export interface EncryptedFileStore {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  delete(key: string): Promise<boolean>;
  list(): Promise<string[]>;
  has(key: string): Promise<boolean>;
}

interface StoreData {
  version: number;
  secrets: Record<string, string>; // key -> base64 encrypted value
}

const STORE_VERSION = 1;

export function createEncryptedFileStore(
  filePath: string,
  masterPassword: string
): EncryptedFileStore {
  // Ensure directory exists
  const dir = dirname(filePath);
  if (!existsSync(dir)) {
    mkdirSync(dir, { recursive: true, mode: 0o700 });
  }

  async function loadStore(): Promise<StoreData> {
    try {
      const file = Bun.file(filePath);
      if (!(await file.exists())) {
        return { version: STORE_VERSION, secrets: {} };
      }

      const encryptedData = new Uint8Array(await file.arrayBuffer());
      const decrypted = await decryptWithPassword(encryptedData, masterPassword);
      return JSON.parse(decrypted) as StoreData;
    } catch {
      // If decryption fails or file is corrupted, start fresh
      return { version: STORE_VERSION, secrets: {} };
    }
  }

  async function saveStore(data: StoreData): Promise<void> {
    const json = JSON.stringify(data);
    const encrypted = await encryptWithPassword(json, masterPassword);

    // Write with restricted permissions
    await Bun.write(filePath, encrypted, { mode: 0o600 });
  }

  return {
    async get(key: string): Promise<string | null> {
      const store = await loadStore();
      const encrypted = store.secrets[key];
      if (!encrypted) return null;

      // The value is stored as base64 of encrypted bytes
      const encryptedBytes = Buffer.from(encrypted, "base64");
      return decryptWithPassword(new Uint8Array(encryptedBytes), masterPassword);
    },

    async set(key: string, value: string): Promise<void> {
      const store = await loadStore();
      const encrypted = await encryptWithPassword(value, masterPassword);
      store.secrets[key] = Buffer.from(encrypted).toString("base64");
      await saveStore(store);
    },

    async delete(key: string): Promise<boolean> {
      const store = await loadStore();
      if (!(key in store.secrets)) return false;
      delete store.secrets[key];
      await saveStore(store);
      return true;
    },

    async list(): Promise<string[]> {
      const store = await loadStore();
      return Object.keys(store.secrets);
    },

    async has(key: string): Promise<boolean> {
      const store = await loadStore();
      return key in store.secrets;
    },
  };
}
