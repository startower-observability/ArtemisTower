# Discord

Goal: connect **Discord** to your AI assistant.

Connect ArtemisTower to your Discord server using a custom bot, allowing for rich interactions and channel-specific commands.

## Quick Setup (Beginner)

1. **Create Application**: Go to the [Discord Developer Portal](https://discord.com/developers/applications) and create a new application.
2. **Setup Bot**: In the **Bot** section, copy your **Token** and ensure **Message Content Intent** is toggled ON.
3. **Configure Artemis**: Add your token to the `config.json` file.
4. **Invite Bot**: Use the OAuth2 URL Generator to invite your bot to a server with `Send Messages` and `Read Message History` permissions.
5. **Start**: Execute `artemis discord start` to connect.

### Sample Config
```json5
{
  "bridges": {
    "discord": {
      "enabled": true,
      "token": "OTg3NjU0MzIxMDk4NzY1NDMy.G1V2W3.XyZ_AbC123...", // Your Bot Token
      "prefix": "!"
    }
  }
}
```

## Verify

Confirm your bot is connected and ready:

```bash
artemis status --deep
```

## FAQ

**Does this support Discord Slash Commands?**
Yes, the bridge is designed to handle both prefix-based commands and modern Slash Commands.

**Can I run multiple Discord bots?**
The current bridge implementation supports one primary bot instance per configuration.

## Troubleshooting (Quick)

**Bot shows as 'Offline'**
- **Fix**: Ensure `artemis discord start` is running and that your server has internet access.

**Missing Permissions**
- **Fix**: Check that the bot has been granted the `View Channels` and `Send Messages` permissions in the specific Discord categories or channels.
