/**
 * Main Vault service - hybrid storage with keytar + encrypted file fallback
 */

import { homedir } from "node:os";
import { join } from "node:path";
import { type EncryptedFileStore, createEncryptedFileStore } from "./encrypted-file.js";
import { type KeytarStore, createKeytarStore, isKeytarAvailable } from "./keytar-store.js";

export interface VaultOptions {
  /** Directory for storing encrypted files (default: ~/.artemis) */
  dataDir?: string;
  /** Master password for encrypted file storage (required if keytar unavailable) */
  masterPassword?: string;
  /** Force use of encrypted file storage even if keytar is available */
  forceFileStorage?: boolean;
}

export interface VaultService {
  /** Get a secret by key */
  get(key: string): Promise<string | null>;
  /** Set a secret */
  set(key: string, value: string): Promise<void>;
  /** Delete a secret */
  delete(key: string): Promise<boolean>;
  /** List all secret keys */
  list(): Promise<string[]>;
  /** Check if a secret exists */
  has(key: string): Promise<boolean>;
  /** Get the storage backend type */
  getBackendType(): "keytar" | "encrypted-file";
}

const DEFAULT_DATA_DIR = join(homedir(), ".artemis");
const VAULT_FILE = "vault.enc";

export async function createVault(options: VaultOptions = {}): Promise<VaultService> {
  const dataDir = options.dataDir ?? DEFAULT_DATA_DIR;
  const forceFileStorage = options.forceFileStorage ?? false;

  let backend: KeytarStore | EncryptedFileStore;
  let backendType: "keytar" | "encrypted-file";

  // Try keytar first unless forced to use file storage
  if (!forceFileStorage && (await isKeytarAvailable())) {
    backend = createKeytarStore();
    backendType = "keytar";
  } else {
    // Fall back to encrypted file storage
    if (!options.masterPassword) {
      throw new Error(
        "Master password is required for encrypted file storage. " +
          "Either install keytar for OS keychain support, or provide a master password."
      );
    }

    const vaultPath = join(dataDir, VAULT_FILE);
    backend = createEncryptedFileStore(vaultPath, options.masterPassword);
    backendType = "encrypted-file";
  }

  return {
    async get(key: string): Promise<string | null> {
      return backend.get(key);
    },

    async set(key: string, value: string): Promise<void> {
      if (!key || key.startsWith("__")) {
        throw new Error("Invalid key: keys cannot be empty or start with '__'");
      }
      return backend.set(key, value);
    },

    async delete(key: string): Promise<boolean> {
      return backend.delete(key);
    },

    async list(): Promise<string[]> {
      const keys = await backend.list();
      // Filter out internal keys
      return keys.filter((k) => !k.startsWith("__"));
    },

    async has(key: string): Promise<boolean> {
      return backend.has(key);
    },

    getBackendType(): "keytar" | "encrypted-file" {
      return backendType;
    },
  };
}
