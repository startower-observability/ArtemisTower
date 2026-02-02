# @artemis/auth

Authentication profile management for LLM providers.

## Installation

```bash
bun add @artemis/auth
```

## Features

- API key authentication
- OAuth with PKCE (for Antigravity)
- Token refresh management
- Multiple profile support
- Vault integration for secure storage

## Usage

### API Key Auth

```typescript
import { AuthService } from '@artemis/auth';

const auth = new AuthService(vault);

// Add API key profile
await auth.addProfile({
  provider: 'openai',
  type: 'api-key',
  apiKey: 'sk-...'
});

// Get credentials
const creds = await auth.getCredentials('openai');
```

### OAuth (Antigravity)

```typescript
// Start OAuth flow
const { url, verifier } = await auth.startOAuth('antigravity');
console.log('Visit:', url);

// Complete with callback code
await auth.completeOAuth('antigravity', code, verifier);

// Tokens refresh automatically
const creds = await auth.getCredentials('antigravity');
```

### Profile Management

```typescript
// List profiles
const profiles = await auth.listProfiles();

// Set default
await auth.setDefault('anthropic');

// Remove profile
await auth.removeProfile('openai');
```

## Supported Providers

| Provider | Auth Type |
|----------|-----------|
| OpenAI | API Key |
| Anthropic | API Key |
| Google | API Key |
| Antigravity | OAuth PKCE |
