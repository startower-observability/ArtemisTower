# Telegram Bridge

Telegram messaging bridge for ArtemisTower using grammY.

## Features

- Bot API integration
- Private chats
- Group chats
- Inline keyboards
- Reply keyboards
- File attachments
- Polling and webhook modes

## Setup

1. Message [@BotFather](https://t.me/botfather)
2. Create bot with `/newbot`
3. Copy bot token
4. Configure: `bun run cli config set bridges.telegram.token YOUR_TOKEN`
5. Start: `bun run cli telegram start`

## Commands

| Command | Description |
|---------|-------------|
| `telegram start` | Start bridge |
| `telegram stop` | Stop bridge |
| `telegram restart` | Restart bridge |
| `telegram status` | Check connection |

## Modes

### Polling (Default)

For development:

```json
{
  "bridges": {
    "telegram": {
      "mode": "polling"
    }
  }
}
```

### Webhook (Production)

For production:

```json
{
  "bridges": {
    "telegram": {
      "mode": "webhook",
      "webhookUrl": "https://your-domain.com/telegram"
    }
  }
}
```

## Configuration

```json
{
  "bridges": {
    "telegram": {
      "enabled": true,
      "token": "YOUR_BOT_TOKEN",
      "mode": "polling"
    }
  }
}
```

## Message Flow

```
Telegram → grammY → Bridge → NMF → Bus → Orchestrator
                                          ↓
Telegram ← grammY ← Bridge ← NMF ← Bus ← Response
```
