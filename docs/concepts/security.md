---
title: Security
description: Security architecture and best practices
---

# Security

ArtemisTower is designed with security as a first-class concern.

## Security Principles

### Defense in Depth

Multiple security layers protect against failures:

1. **Gateway**: First line validation
2. **Sandbox**: Isolated execution
3. **Vault**: Encrypted secrets
4. **Audit**: Tamper-evident logging

### Zero Trust

Every request is verified, regardless of origin:

- Internal IPC requests authenticated
- Session tokens validated
- User identity confirmed

### Least Privilege

Components have minimal permissions:

- Bridges cannot access Vault
- Sandbox has restricted filesystem access
- Tools only get required permissions

## Security Components

### Gateway Security

| Feature | Description |
|---------|-------------|
| Content Scanning | 20+ prompt injection patterns |
| PII Stripping | 15+ PII types detected |
| Rate Limiting | Token bucket per user |
| Validation | Zod schema enforcement |

### Secret Management

Secrets are never stored in plaintext:

1. **OS Keychain** (preferred)
   - macOS Keychain
   - Windows Credential Manager
   - Linux Secret Service

2. **Encrypted File** (fallback)
   - AES-256-GCM encryption
   - PBKDF2 key derivation
   - Secure key storage

### Sandbox Isolation

All code execution in Deno isolates:

- Separate V8 isolate per execution
- Permission whitelisting
- Path restrictions
- Execution timeouts
- Resource limits

### Audit Logging

Every action cryptographically logged:

- Hash chain for integrity
- Tamper detection
- Full event history
- Compliance support

## Threat Mitigations

### Prompt Injection

**Threat**: Malicious prompts manipulating agent behavior

**Mitigations**:
- Pattern-based detection (20+ patterns)
- Heuristic analysis
- Input sanitization
- Context isolation

### Data Exfiltration

**Threat**: Secrets leaked to LLM providers

**Mitigations**:
- PII stripping before LLM calls
- Secret redaction in logs
- Token references instead of raw secrets
- Output scanning

### Arbitrary Code Execution

**Threat**: Malicious code running on host

**Mitigations**:
- Deno sandbox enforcement
- Permission controls
- Path whitelisting
- Execution timeouts

### Session Hijacking

**Threat**: Unauthorized session access

**Mitigations**:
- Session encryption
- Token rotation
- IP validation
- Timeout enforcement

## Best Practices

### API Key Management

```bash
# Use auth command (stores encrypted)
artemis auth login --provider openai

# Never use environment variables for production
# Never commit API keys to version control
```

### Production Deployment

1. Enable all security features
2. Use HTTPS for external access
3. Set up proper firewall rules
4. Enable audit logging
5. Regular security updates

### Monitoring

```bash
# Check for security events
artemis logs show --level warn

# Review audit log
artemis logs show --service event-store
```
