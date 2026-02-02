/**
 * @artemis/vault
 *
 * Secure secret storage using OS Keychain with AES-256-GCM fallback.
 * Secrets are never stored as plaintext on disk.
 */

export { createVault, type VaultService, type VaultOptions } from "./vault.js";
export { createEncryptedFileStore, type EncryptedFileStore } from "./encrypted-file.js";
export { createKeytarStore, type KeytarStore, isKeytarAvailable } from "./keytar-store.js";
export {
  generateKey,
  deriveKey,
  generateSalt,
  encrypt,
  decrypt,
  encryptWithPassword,
  decryptWithPassword,
  exportKey,
  importKey,
} from "./crypto.js";
