# WhatsApp

Goal: connect **WhatsApp** to your AI assistant.

The WhatsApp bridge uses the Baileys library to provide a seamless connection to your WhatsApp account without requiring the official Business API.

## Quick Setup (Beginner)

1. **Start the bridge**: Run `artemis whatsapp start` to begin the process.
2. **Scan the QR**: A QR code will appear in your terminal.
3. **Link your device**: Open WhatsApp on your phone -> **Settings** -> **Linked Devices** -> **Link a Device** and scan the code.
4. **Verify**: Run `artemis whatsapp status` to confirm you are online.

### Sample Config
```json5
{
  "bridges": {
    "whatsapp": {
      "enabled": true,
      // Location for authentication credentials
      "sessionsPath": "~/.artemis/sessions/whatsapp"
    }
  }
}
```

## Verify

Check if your WhatsApp bridge is active and connected:

```bash
artemis status --deep
```

## FAQ

**Can I use my personal WhatsApp account?**
Yes, this bridge works with standard WhatsApp accounts by emulating a web session.

**Does my phone need to stay online?**
While Multi-Device support allows the bot to run independently, it is recommended that your phone connects to the internet periodically to maintain the session.

## Troubleshooting (Quick)

**Session expired**
- **Fix**: Run `artemis whatsapp logout` followed by `artemis whatsapp login` to generate a new QR code and re-authenticate.

**Messages not sending**
- **Fix**: Verify that your account hasn't been rate-limited by WhatsApp for sending too many messages in a short period.
