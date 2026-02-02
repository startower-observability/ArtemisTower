---
title: Rate Limiting
description: Throttling and resource protection
---

# Rate Limiting

Goal: go from **unprotected API endpoints** → **fair-use resource management** as quickly as possible

Artemis uses a token-bucket algorithm to prevent resource exhaustion and protect your LLM budget from runaway agents or abusive users.

## Quick Setup (Beginner)

1. Enable rate limiting in your `config.json5`.
2. Set a global limit for requests per minute.

Minimal config:
```json5
{
  "gateway": {
    "rateLimit": {
      "enabled": true,
      "windowMs": 60000, // 1 minute
      "maxRequests": 50
    }
  }
}
```

## Verify

Check your current rate limit usage:
```bash
curl http://localhost:3000/stats
```

## Why it matters

LLM tokens are expensive. Rate limiting at the Gateway (Tier 1) ensures that no single user or channel can drain your entire daily quota or cause your system to hit upstream provider limits (Tier 5), maintaining financial and operational stability.

## Advanced Configuration

### Per-User Limits
Assign higher limits to administrators and lower limits to guest users.

```json5
{
  "gateway": {
    "rateLimit": {
      "users": {
        "admin-uuid": { "maxRequests": 500 },
        "guest-uuid": { "maxRequests": 10 }
      }
    }
  }
}
```

### Per-Channel Limits
Limit requests based on the entry point (e.g., lower limits for WhatsApp, higher for Discord).

```json5
{
  "gateway": {
    "rateLimit": {
      "channels": {
        "whatsapp": { "maxRequests": 20 },
        "discord": { "maxRequests": 100 }
      }
    }
  }
}
```

## How It Works

Artemis implements the **Token Bucket** algorithm:
- Every user has a "bucket" that holds a maximum number of tokens.
- Every request consumes one token.
- Tokens are refilled at a constant rate defined by `windowMs`.
- If the bucket is empty, the request is rejected with a `429 Too Many Requests` status.

## FAQ

**What happens when a user is rate limited?**
The user receives a `429` error response. If they are using a supported channel (like Discord), the agent will automatically notify them of the cooldown period.

**Does the gateway rate limit its own outgoing requests to LLMs?**
No, this rate limiter is for *incoming* requests to the Gateway. Upstream rate limiting to providers is handled by the `agent` service.

## Troubleshooting (Quick)

**Users are being limited too early**
- The `windowMs` might be too long or `maxRequests` too low for your traffic.
- Fix: Increase `maxRequests` or decrease `windowMs` in `config.json5`.

**Stats show 0 requests limited despite heavy load**
- Rate limiting might be disabled or you are testing from an IP/User in the `allowlist`.
- Fix: Verify `rateLimit.enabled` is `true`.
