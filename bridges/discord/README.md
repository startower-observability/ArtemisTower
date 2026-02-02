# Discord Bridge

Discord messaging bridge for ArtemisTower using discord.js.

## Features

- Bot integration
- Direct messages
- Server (guild) messages
- Thread replies
- File attachments
- Message splitting for long responses

## Setup

1. Create bot at [Discord Developer Portal](https://discord.com/developers/applications)
2. Copy bot token
3. Configure: `bun run cli config set bridges.discord.token YOUR_TOKEN`
4. Invite bot to server with proper permissions
5. Start: `bun run cli discord start`

## Commands

| Command | Description |
|---------|-------------|
| `discord start` | Start bridge |
| `discord stop` | Stop bridge |
| `discord restart` | Restart bridge |
| `discord status` | Check connection |

## Required Intents

Enable in Developer Portal:

- GUILDS
- GUILD_MESSAGES
- DIRECT_MESSAGES
- MESSAGE_CONTENT

## Required Permissions

- Send Messages
- Read Message History
- Embed Links
- Attach Files

## Configuration

```json
{
  "bridges": {
    "discord": {
      "enabled": true,
      "token": "YOUR_BOT_TOKEN"
    }
  }
}
```

## Message Flow

```
Discord → discord.js → Bridge → NMF → Bus → Orchestrator
                                            ↓
Discord ← discord.js ← Bridge ← NMF ← Bus ← Response
```
