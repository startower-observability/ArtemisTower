/**
 * Keytar-based secret storage using OS keychain
 */

export interface KeytarStore {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  delete(key: string): Promise<boolean>;
  list(): Promise<string[]>;
  has(key: string): Promise<boolean>;
}

const SERVICE_NAME = "artemis-tower";

// Track stored keys in memory since keytar doesn't have list functionality
// This is loaded from a separate metadata entry
const KEYS_METADATA_KEY = "__artemis_keys__";

let keytarModule: typeof import("keytar") | null = null;

/**
 * Check if keytar is available on this system
 */
export async function isKeytarAvailable(): Promise<boolean> {
  try {
    keytarModule = await import("keytar");
    // Try a simple operation to verify it works
    await keytarModule.findCredentials(SERVICE_NAME);
    return true;
  } catch {
    keytarModule = null;
    return false;
  }
}

/**
 * Get the keytar module (throws if not available)
 */
async function getKeytar(): Promise<typeof import("keytar")> {
  if (keytarModule) return keytarModule;

  try {
    keytarModule = await import("keytar");
    return keytarModule;
  } catch {
    throw new Error("Keytar is not available. Install keytar or use encrypted file storage.");
  }
}

export function createKeytarStore(): KeytarStore {
  async function loadKeysList(): Promise<string[]> {
    const keytar = await getKeytar();
    const keysJson = await keytar.getPassword(SERVICE_NAME, KEYS_METADATA_KEY);
    if (!keysJson) return [];
    try {
      return JSON.parse(keysJson) as string[];
    } catch {
      return [];
    }
  }

  async function saveKeysList(keys: string[]): Promise<void> {
    const keytar = await getKeytar();
    await keytar.setPassword(SERVICE_NAME, KEYS_METADATA_KEY, JSON.stringify(keys));
  }

  return {
    async get(key: string): Promise<string | null> {
      const keytar = await getKeytar();
      return keytar.getPassword(SERVICE_NAME, key);
    },

    async set(key: string, value: string): Promise<void> {
      const keytar = await getKeytar();
      await keytar.setPassword(SERVICE_NAME, key, value);

      // Update keys list
      const keys = await loadKeysList();
      if (!keys.includes(key)) {
        keys.push(key);
        await saveKeysList(keys);
      }
    },

    async delete(key: string): Promise<boolean> {
      const keytar = await getKeytar();
      const deleted = await keytar.deletePassword(SERVICE_NAME, key);

      if (deleted) {
        // Update keys list
        const keys = await loadKeysList();
        const index = keys.indexOf(key);
        if (index > -1) {
          keys.splice(index, 1);
          await saveKeysList(keys);
        }
      }

      return deleted;
    },

    async list(): Promise<string[]> {
      return loadKeysList();
    },

    async has(key: string): Promise<boolean> {
      const value = await this.get(key);
      return value !== null;
    },
  };
}
