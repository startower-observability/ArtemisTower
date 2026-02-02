# @artemis/vault

Secure secret management with hybrid encryption.

## Installation

```bash
bun add @artemis/vault
```

## Features

- OS Keychain integration via Keytar
- AES-256-GCM encrypted file fallback
- PBKDF2 key derivation
- Automatic provider selection

## Usage

```typescript
import { VaultService } from '@artemis/vault';

const vault = new VaultService();

// Store a secret
await vault.set('api-key', 'sk-abc123...');

// Retrieve a secret
const key = await vault.get('api-key');

// Delete a secret
await vault.delete('api-key');

// List all keys
const keys = await vault.list();
```

## Storage Backends

### OS Keychain (Preferred)

Uses the operating system's secure storage:

- **macOS**: Keychain
- **Windows**: Credential Manager
- **Linux**: Secret Service (GNOME Keyring, KWallet)

### Encrypted File (Fallback)

When keychain is unavailable:

- AES-256-GCM encryption
- PBKDF2 key derivation (100,000 iterations)
- Stored at `~/.artemis/vault.enc`

## Security

- Secrets are never stored in plaintext
- Keys are derived from machine-specific data
- Automatic fallback on keychain failure
