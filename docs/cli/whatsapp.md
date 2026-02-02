---
title: artemis whatsapp
description: Manage WhatsApp bridge
---

# `artemis whatsapp`

Connect ArtemisTower to your WhatsApp account to interact with your assistant through mobile messaging.

## Synopsis

```bash
artemis whatsapp <command> [options]
```

## Commands

| Command | Description |
|---------|-------------|
| `start` | Initialize the WhatsApp bridge and display the connection QR code |
| `stop` | Disconnect the WhatsApp bridge |
| `restart` | Quickly stop and start the bridge to refresh the connection |
| `status` | View connection state and account details |
| `logout` | Terminate the current session and remove stored credentials |

## Options

| Flag | Description |
|------|-------------|
| --help | Show help for this command |
| --verbose | Enable detailed debug output |

## Examples

```bash
# Start the bridge for the first time
artemis whatsapp start

# Check if the bridge is currently online
artemis whatsapp status

# Disconnect and wipe session data
artemis whatsapp logout
```

## Connection Guide

1. Run `artemis whatsapp start`.
2. Open WhatsApp on your mobile phone.
3. Navigate to **Settings > Linked Devices**.
4. Tap **Link a Device** and scan the QR code displayed in your terminal.

## FAQ

**Can I use my primary WhatsApp account?**
Yes, but it is recommended to use a dedicated number for your AI assistant to avoid message clutter.

**Does my phone need to stay online?**
ArtemisTower uses Multi-Device support, so once linked, your phone does not need to remain connected to the internet.

**Are my messages private?**
Messages are processed locally by your ArtemisTower instance. However, they still pass through WhatsApp's servers (end-to-end encrypted).

## Troubleshooting

**QR code is not appearing or is corrupted**
- **Issue**: Terminal size is too small or does not support UTF-8 characters.
- **Fix**: Expand your terminal window and ensure your terminal emulator supports Unicode.

**Frequent disconnections**
- **Issue**: The session is being invalidated or used by another instance.
- **Fix**: Run `artemis whatsapp logout` and re-link the device to create a fresh, stable session.

**Messages are not being received**
- **Issue**: The bridge is running but the event loop is blocked.
- **Fix**: Check `artemis logs tail --service whatsapp` for errors and ensure your internet connection is stable.
