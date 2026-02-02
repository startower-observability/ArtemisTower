# Gateway Service

Security gateway for ArtemisTower.

## Features

- Request validation (Zod schemas)
- Prompt injection detection (20+ patterns)
- PII stripping (15+ types)
- Rate limiting (token bucket)
- Security policies

## Usage

### Start Gateway

```bash
bun run gateway
```

### HTTP Endpoints

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/health` | GET | Health check |
| `/ready` | GET | Readiness check |
| `/stats` | GET | Gateway statistics |
| `/scan` | POST | Scan content |
| `/message` | POST | Process message |

### Configuration

```json
{
  "gateway": {
    "port": 3000,
    "rateLimit": {
      "windowMs": 60000,
      "maxRequests": 100
    },
    "security": {
      "scanContent": true,
      "stripPII": true
    }
  }
}
```

## Content Scanning

20+ patterns detect prompt injection:

- Instruction override
- Role manipulation
- Output manipulation
- Encoding attacks
- Context injection

## PII Stripping

15+ PII types detected and redacted:

- Email, Phone, SSN
- Credit cards
- IP addresses
- API keys
- And more...

## Rate Limiting

Token bucket algorithm:

- Per-user limits
- Per-channel limits
- Configurable windows
