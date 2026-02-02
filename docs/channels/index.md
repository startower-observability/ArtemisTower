# Channels

Goal: connect **messaging platforms** to your AI assistant.

## Quick Setup (Beginner)

1. **Choose a platform**: Select WhatsApp, Discord, or Telegram.
2. **Configuration**: Add the platform settings to your `config.json`.
3. **Launch**: Start the bridge service using the `artemis` command.
4. **Validation**: Use the status command to confirm the bridge is active.

### Sample Config
```json5
{
  "bridges": {
    // Enable and configure your preferred channels
    "whatsapp": { "enabled": true },
    "discord": { "enabled": true },
    "telegram": { "enabled": true }
  }
}
```

## Verify

Run the following command to check the status of all active bridges:

```bash
artemis status --deep
```

## FAQ

**Can I run multiple channels at once?**
Yes. ArtemisTower supports simultaneous connections to multiple messaging platforms.

**Are my messages secure?**
Absolutely. Messages are processed through an internal bus and are only stored if you explicitly enable the Event Store for auditing purposes.

## Troubleshooting (Quick)

**Bridge fails to start**
- **Fix**: Double-check your `config.json` for syntax errors and ensure all required tokens/credentials are provided.

**Messages aren't being processed**
- **Fix**: Ensure the `orchestrator` service is running, as it handles the logic for all incoming messages from bridges.
