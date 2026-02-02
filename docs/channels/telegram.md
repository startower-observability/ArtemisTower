# Telegram

Goal: connect **Telegram** to your AI assistant.

Integrate ArtemisTower with Telegram using the grammY framework for fast and reliable message delivery.

## Quick Setup (Beginner)

1. **Create Bot**: Message [@BotFather](https://t.me/botfather) on Telegram and use the `/newbot` command.
2. **Get Token**: Copy the API token provided by BotFather.
3. **Configure**: Enter the token into your `config.json`.
4. **Start Bridge**: Run `artemis telegram start` in your terminal.
5. **Initialize**: Find your bot on Telegram and send the `/start` command.

### Sample Config
```json5
{
  "bridges": {
    "telegram": {
      "enabled": true,
      "token": "123456789:ABCdefGHIjklMNOpqrSTUvwxYZ", // Your Telegram Token
      "mode": "polling" // Use 'polling' for simple setup or 'webhook' for production
    }
  }
}
```

## Verify

Check the status of your Telegram connection:

```bash
artemis status --deep
```

## FAQ

**How do I change the bot's name or bio?**
Use the commands `/setname`, `/setdescription`, and `/setabouttext` while chatting with [@BotFather](https://t.me/botfather).

**Does this work in Telegram Groups?**
Yes. Invite the bot to your group and ensure "Privacy Mode" is disabled via BotFather if you want it to see all messages.

## Troubleshooting (Quick)

**Bot not responding**
- **Fix**: Verify your token is correct and ensure the bridge is running with `artemis telegram start`.

**Webhook errors**
- **Fix**: If using `webhook` mode, ensure your server has a valid SSL certificate and the `webhookUrl` is publicly accessible. Switch to `polling` for easier local testing.
