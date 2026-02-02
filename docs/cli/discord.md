---
title: artemis discord
description: Manage Discord bridge
---

# `artemis discord`

Integrate ArtemisTower with Discord to enable AI assistance within your servers and private messages.

## Synopsis

```bash
artemis discord <command> [options]
```

## Commands

| Command | Description |
|---------|-------------|
| `start` | Launch the Discord bot and establish a connection to the Discord Gateway |
| `stop` | Disconnect the bot and shut down the bridge |
| `restart` | Refresh the Discord connection |
| `status` | Display bot username, connected guilds, and uptime |

## Options

| Flag | Description |
|------|-------------|
| --help | Show help for this command |
| --verbose | Enable detailed debug output |

## Examples

```bash
# Configure your bot token
artemis config set bridges.discord.token YOUR_BOT_TOKEN

# Start the Discord bridge
artemis discord start

# Verify the bot's status
artemis discord status
```

## Setup Guide

1. **Create Application**: Visit the [Discord Developer Portal](https://discord.com/developers/applications) and create a "New Application".
2. **Bot Token**: In the "Bot" tab, click "Reset Token" to get your bot token.
3. **Configuration**: Save the token using `artemis config set bridges.discord.token YOUR_TOKEN`.
4. **Permissions**: Enable "Message Content Intent" in the Bot settings so the assistant can read messages.
5. **Invite**: Use the OAuth2 URL Generator to invite the bot to your server with `bot` and `Send Messages` permissions.

## FAQ

**Can the bot read all messages in a server?**
Only if you have enabled the "Message Content Intent" in the Discord Developer Portal and the bot has permission to view the channel.

**Does it support Slash Commands?**
Yes, ArtemisTower automatically registers basic slash commands for interaction.

**Can I run multiple Discord bots?**
The current version supports one Discord bot configuration per ArtemisTower instance.

## Troubleshooting

**Bot shows as "Offline" after starting**
- **Issue**: Incorrect token or lack of internet connectivity.
- **Fix**: Re-verify your token in the config and check `artemis logs tail --service discord` for "Login failure" messages.

**Bot is online but not responding**
- **Issue**: Missing permissions or "Message Content Intent" is disabled.
- **Fix**: Ensure the bot has `View Channel` and `Send Messages` permissions in the specific Discord channel.

**"Privileged Intent" error**
- **Issue**: The bot is trying to read message content without permission.
- **Fix**: Go to the Discord Developer Portal, select your app, go to "Bot", and toggle "Message Content Intent" to ON.
