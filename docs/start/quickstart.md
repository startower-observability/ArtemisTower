---
title: Quickstart
description: Get ArtemisTower running in 5 minutes
---

# Quickstart

Goal: go from **install** → **first message** as quickly as possible.

## Quick Setup (Beginner)

1. **Install & Init**
   ```bash
   bun install -g @artemis/cli && artemis init
   ```

2. **Authenticate**
   ```bash
   artemis auth login --provider openai
   ```

3. **Chat**
   ```bash
   artemis chat
   ```

Minimal config (`~/.artemis/config.json5`):
```json5
{
  // Default configuration
  "version": "1.0.0",
  "preferences": {
    "theme": "dark",
    "defaultModel": "gpt-4o"
  }
}
```

## Verify

Run this command to check success:
```bash
artemis status
```

## Connect Channels (Optional)

| Platform | Command | Action |
| :--- | :--- | :--- |
| **WhatsApp** | `artemis whatsapp start` | Scan QR code |
| **Discord** | `artemis discord start` | Provide Bot Token |
| **Telegram** | `artemis telegram start` | Provide Bot Token |

## FAQ

**Do I need to keep the terminal open?**
For `artemis chat`, yes. For bridges like WhatsApp, use `artemis start --daemon`.

**Is there a UI?**
ArtemisTower is primarily CLI-first, but it can be connected to messaging apps for a mobile/desktop UI experience.

## Troubleshooting (Quick)

**QR Code not appearing**
- Terminal padding or font size might be too small.
- Fix: Increase terminal window size or zoom out.

**Bridge fails to start**
- Missing credentials in config.
- Fix: Run `artemis config set bridges.[platform].token [TOKEN]`.
