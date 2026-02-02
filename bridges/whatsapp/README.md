# WhatsApp Bridge

WhatsApp messaging bridge for ArtemisTower using Baileys.

## Features

- Multi-device WhatsApp Web API
- QR code authentication
- Message normalization to NMF
- Session persistence
- Media support (images, audio, video, documents)

## Usage

### Start Bridge

```bash
bun run cli whatsapp start
```

### Commands

| Command | Description |
|---------|-------------|
| `whatsapp start` | Start bridge |
| `whatsapp stop` | Stop bridge |
| `whatsapp restart` | Restart bridge |
| `whatsapp status` | Check connection |
| `whatsapp logout` | Logout session |

## Authentication

On first start, a QR code is displayed:

1. Open WhatsApp on phone
2. Go to Settings → Linked Devices
3. Tap "Link a Device"
4. Scan QR code

## Session Storage

Sessions stored at `~/.artemis/sessions/whatsapp/`:

- `creds.json` - Authentication credentials
- `app-state-sync-*.json` - State sync data

## Message Flow

```
WhatsApp → Baileys → Bridge → NMF → Bus → Orchestrator
                                          ↓
WhatsApp ← Baileys ← Bridge ← NMF ← Bus ← Response
```

## Configuration

```json
{
  "bridges": {
    "whatsapp": {
      "enabled": true,
      "sessionsPath": "~/.artemis/sessions/whatsapp"
    }
  }
}
```
