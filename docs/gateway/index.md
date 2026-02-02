---
title: Gateway
description: Secure your AI infrastructure with the Artemis Gateway
---

# Gateway

Goal: go from **exposed LLM endpoints** → **secure, audited, and rate-limited AI infrastructure** as quickly as possible

The Security Gateway is your first line of defense, acting as a programmable proxy between users and your AI models. It handles authentication, sanitizes inputs, and ensures your system remains resilient under load.

<CardGroup cols={2}>
  <Card title="Endpoints" icon="network-wired" href="/gateway/endpoints">
    HTTP API reference and integration points
  </Card>
  <Card title="Security Policies" icon="shield" href="/gateway/policies">
    Configure prompt injection and content rules
  </Card>
  <Card title="PII Stripping" icon="user-shield" href="/gateway/pii-stripping">
    Automatic PII detection and redaction
  </Card>
  <Card title="Rate Limiting" icon="gauge" href="/gateway/rate-limiting">
    Protect your budget and system with throttling
  </Card>
</CardGroup>

## Quick Setup (Beginner)

1. Ensure your `artemis` CLI is configured.
2. Start the gateway service.

Minimal config (`config.json5`):
```json5
{
  "gateway": {
    "port": 3000,
    "security": {
      "scanContent": true,
      "stripPII": true
    }
  }
}
```

## Verify

Run this command to check if the gateway is responding:
```bash
artemis status --service gateway
```

Or check the health endpoint directly:
```bash
curl http://localhost:3000/health
```

## Why it matters

Directly exposing LLMs to user input is dangerous. The Gateway provides a centralized layer to enforce security "Citadel" principles (Tier 1), ensuring that even if an agent is compromised, the gateway can still block malicious egress or sensitive data leakage.

## Architecture

The Gateway processes requests in a strict sequential pipeline to ensure maximum security:

```mermaid
graph LR
    Request[Incoming Request] --> Validate[Validation]
    Validate --> Scan[Content Scanning]
    Scan --> PII[PII Stripping]
    PII --> RateLimit[Rate Limiting]
    RateLimit --> Forward[Forward to Orchestrator]
```

## FAQ

**Does the gateway add latency?**
The gateway is built on Bun's high-performance networking stack. Typical overhead is < 10ms for standard PII and security scanning.

**Can I run multiple gateways?**
Yes. You can scale the gateway horizontally behind a load balancer for high-availability setups.

## Troubleshooting (Quick)

**Connection Refused**
- The gateway service isn't responding on the configured port.
- Fix: Ensure `artemis start` has initialized the gateway service and check `artemis logs --service gateway`.

**403 Forbidden on all requests**
- Your security threshold might be too aggressive or your IP is not whitelisted.
- Fix: Check `gateway.security.blockThreshold` in your config.
