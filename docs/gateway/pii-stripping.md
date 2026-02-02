---
title: PII Stripping
description: Automatic detection and redaction of sensitive data
---

# PII Stripping

Goal: go from **leaking sensitive data** → **privacy-compliant AI logs** as quickly as possible

Artemis automatically identifies Personally Identifiable Information (PII) in user prompts and redacts it before sending it to the LLM or storing it in audit logs.

## Quick Setup (Beginner)

1. Enable PII stripping in your `config.json5`.
2. Choose your default action (redact, hash, or remove).

Minimal config:
```json5
{
  "gateway": {
    "pii": {
      "enabled": true,
      "action": "redact" // Options: "redact", "hash", "remove", "log"
    }
  }
}
```

## Verify

Check if your PII is being caught by the gateway:
```bash
artemis logs --service gateway --level info | grep PII
```

## Why it matters

Sending PII to 3rd-party LLM providers can violate compliance (GDPR, HIPAA). By stripping data at the Gateway (Tier 1), you ensure that your "Working Memory" and external logs only contain anonymized tokens, while the original data is securely vaulted locally if needed.

## Supported PII Types

Artemis detects 15+ PII types out of the box:

| Type | Redacted As | Example |
|:---|:---|:---|
| Email | `[EMAIL]` | `user@example.com` |
| Phone | `[PHONE]` | `+1-555-0199` |
| SSN | `[SSN]` | `123-45-6789` |
| Credit Card | `[CREDIT_CARD]` | `4111-XXXX-XXXX-XXXX` |
| API Keys | `[API_KEY]` | `sk-ant-api03-...` |
| Names | `[NAME]` | `John Smith` |

## Advanced Configuration

### Selective Redaction
Only strip specific types of data.

```json5
{
  "gateway": {
    "pii": {
      "types": ["email", "credit_card", "ssn"]
    }
  }
}
```

### Response Restoration
If enabled, the gateway can swap tokens back for original values in the final response sent to the user.

```json5
{
  "gateway": {
    "pii": {
      "restoreOnResponse": true
    }
  }
}
```

## FAQ

**Where is the original data stored?**
If `action` is `redact`, the original data is stored in the encrypted Event Store (Tier 0). It is never sent to the LLM provider.

**Does this work for images?**
Currently, PII stripping is text-based. Multi-modal PII detection for images is planned for future releases.

## Troubleshooting (Quick)

**PII is not being redacted**
- Ensure `gateway.pii.enabled` is `true` and the service was restarted.
- Fix: Run `artemis restart --service gateway` after updating config.

**Names are not being caught**
- Name detection uses a dictionary and heuristic approach which may miss unique or non-English names.
- Fix: Add specific sensitive strings to `gateway.security.customPatterns`.
