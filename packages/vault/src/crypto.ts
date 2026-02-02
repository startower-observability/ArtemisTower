/**
 * Cryptographic utilities for AES-256-GCM encryption
 */

const ALGORITHM = "AES-GCM";
const KEY_LENGTH = 256;
const IV_LENGTH = 12; // 96 bits for GCM
const TAG_LENGTH = 128; // bits
const SALT_LENGTH = 16;
const PBKDF2_ITERATIONS = 100000;

/**
 * Generate a random encryption key
 */
export async function generateKey(): Promise<CryptoKey> {
  return crypto.subtle.generateKey(
    { name: ALGORITHM, length: KEY_LENGTH },
    true, // extractable
    ["encrypt", "decrypt"]
  );
}

/**
 * Derive a key from a password using PBKDF2
 */
export async function deriveKey(password: string, salt: Uint8Array): Promise<CryptoKey> {
  const encoder = new TextEncoder();
  const passwordBuffer = encoder.encode(password);

  const baseKey = await crypto.subtle.importKey("raw", passwordBuffer, "PBKDF2", false, [
    "deriveBits",
    "deriveKey",
  ]);

  return crypto.subtle.deriveKey(
    {
      name: "PBKDF2",
      salt: salt as Uint8Array<ArrayBuffer>,
      iterations: PBKDF2_ITERATIONS,
      hash: "SHA-256",
    },
    baseKey,
    { name: ALGORITHM, length: KEY_LENGTH },
    true,
    ["encrypt", "decrypt"]
  );
}

/**
 * Generate a random salt for key derivation
 */
export function generateSalt(): Uint8Array {
  return crypto.getRandomValues(new Uint8Array(SALT_LENGTH));
}

/**
 * Generate a random IV for encryption
 */
function generateIV(): Uint8Array {
  return crypto.getRandomValues(new Uint8Array(IV_LENGTH));
}

/**
 * Encrypt data using AES-256-GCM
 * Returns: salt (16 bytes) + iv (12 bytes) + ciphertext + tag
 */
export async function encrypt(plaintext: string, key: CryptoKey): Promise<Uint8Array> {
  const encoder = new TextEncoder();
  const data = encoder.encode(plaintext);
  const iv = generateIV();

  const ciphertext = await crypto.subtle.encrypt(
    { name: ALGORITHM, iv: iv as Uint8Array<ArrayBuffer>, tagLength: TAG_LENGTH },
    key,
    data
  );

  // Combine IV + ciphertext
  const result = new Uint8Array(iv.length + ciphertext.byteLength);
  result.set(iv, 0);
  result.set(new Uint8Array(ciphertext), iv.length);

  return result;
}

/**
 * Encrypt data with a password (includes salt for key derivation)
 * Returns: salt (16 bytes) + iv (12 bytes) + ciphertext + tag
 */
export async function encryptWithPassword(
  plaintext: string,
  password: string
): Promise<Uint8Array> {
  const salt = generateSalt();
  const key = await deriveKey(password, salt);

  const encrypted = await encrypt(plaintext, key);

  // Combine salt + encrypted data
  const result = new Uint8Array(salt.length + encrypted.length);
  result.set(salt, 0);
  result.set(encrypted, salt.length);

  return result;
}

/**
 * Decrypt data using AES-256-GCM
 * Expects: iv (12 bytes) + ciphertext + tag
 */
export async function decrypt(ciphertext: Uint8Array, key: CryptoKey): Promise<string> {
  const iv = ciphertext.slice(0, IV_LENGTH);
  const data = ciphertext.slice(IV_LENGTH);

  const decrypted = await crypto.subtle.decrypt(
    { name: ALGORITHM, iv: iv as Uint8Array<ArrayBuffer>, tagLength: TAG_LENGTH },
    key,
    data
  );

  const decoder = new TextDecoder();
  return decoder.decode(decrypted);
}

/**
 * Decrypt data with a password
 * Expects: salt (16 bytes) + iv (12 bytes) + ciphertext + tag
 */
export async function decryptWithPassword(
  ciphertext: Uint8Array,
  password: string
): Promise<string> {
  const salt = ciphertext.slice(0, SALT_LENGTH);
  const encrypted = ciphertext.slice(SALT_LENGTH);

  const key = await deriveKey(password, salt);
  return decrypt(encrypted, key);
}

/**
 * Export a CryptoKey to a base64 string
 */
export async function exportKey(key: CryptoKey): Promise<string> {
  const exported = await crypto.subtle.exportKey("raw", key);
  return Buffer.from(exported).toString("base64");
}

/**
 * Import a key from a base64 string
 */
export async function importKey(base64Key: string): Promise<CryptoKey> {
  const keyData = Buffer.from(base64Key, "base64");
  return crypto.subtle.importKey("raw", keyData, { name: ALGORITHM, length: KEY_LENGTH }, true, [
    "encrypt",
    "decrypt",
  ]);
}
