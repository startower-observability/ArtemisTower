---
title: artemis telegram
description: Manage Telegram bridge
---

# `artemis telegram`

Connect your ArtemisTower instance to Telegram to access your AI assistant from any device via the Telegram app.

## Synopsis

```bash
artemis telegram <command> [options]
```

## Commands

| Command | Description |
|---------|-------------|
| `start` | Start the Telegram bot listener (polling or webhook) |
| `stop` | Shut down the Telegram bridge |
| `restart` | Restart the Telegram bot service |
| `status` | Check if the bot is connected and view account details |

## Options

| Flag | Description |
|------|-------------|
| --help | Show help for this command |
| --verbose | Enable detailed debug output |

## Examples

```bash
# Set your bot token from @BotFather
artemis config set bridges.telegram.token YOUR_BOT_TOKEN

# Start the bridge
artemis telegram start

# Check connection status
artemis telegram status
```

## Setup Guide

1. **Create Bot**: Find [@BotFather](https://t.me/botfather) on Telegram and send `/newbot`.
2. **Get Token**: Copy the API token provided by BotFather.
3. **Configure**: Save the token in ArtemisTower using `artemis config set bridges.telegram.token YOUR_TOKEN`.
4. **Interact**: Search for your bot's username in Telegram and send a message to start chatting.

## FAQ

**Does it support group chats?**
Yes. You can add the bot to a group. Ensure you have disabled "Group Privacy" in @BotFather settings if you want the bot to read all messages.

**What is the difference between Polling and Webhook?**
Polling (default) checks for new messages every few seconds and works behind firewalls. Webhook is more efficient for production but requires a public URL and SSL certificate.

## Troubleshooting

**Bot is not responding to messages**
- **Issue**: The bridge is not running or the token is invalid.
- **Fix**: Run `artemis telegram status` to check the connection and `artemis logs tail --service telegram` for error logs.

**Webhook errors on start**
- **Issue**: The `webhookUrl` is invalid or the port is not reachable.
- **Fix**: If you are behind a firewall or using a local setup, switch to polling mode: `artemis config set bridges.telegram.mode polling`.

**Bot cannot see messages in groups**
- **Issue**: Privacy mode is enabled in Telegram settings.
- **Fix**: Go to @BotFather, select your bot, go to "Bot Settings" > "Group Privacy", and set it to "Disabled".
