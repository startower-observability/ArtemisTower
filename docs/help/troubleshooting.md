---
title: Troubleshooting
description: Solutions to common problems you might encounter
---

# Troubleshooting

Goal: go from **broken system** → **fully operational** as quickly as possible

This guide helps you resolve common issues with installation, authentication, and bridge connections. ArtemisTower is designed to be resilient, but occasional configuration or environment issues can occur.

## Why it matters
A reliable assistant must be available when you need it. Troubleshooting (Tier 3) empowers you to maintain your "Sentinel" systems without external intervention, ensuring your security policies and agent workflows remain active.

## Installation Issues

### Bun Installation Fails
If `bun install` fails or hangs:
```bash
# Clear the cache and retry
rm -rf node_modules bun.lock
bun install
```

### Missing Native Dependencies
Some core packages (like `keytar`) require native build tools.
- **Windows**: `npm install --global windows-build-tools` (or install VS C++ Build Tools)
- **Linux**: `sudo apt-get install build-essential python3`
- **macOS**: `xcode-select --install`

## Authentication Issues

### API Key Not Working
1. **Verify status**:
   ```bash
   artemis auth status
   ```
2. **Re-add the key**:
   ```bash
   artemis auth login --provider openai
   ```
3. **Check availability**:
   ```bash
   artemis models --provider openai
   ```

### OAuth Flow Fails
If the automatic browser flow doesn't work (e.g., in SSH sessions):
```bash
artemis auth login --provider antigravity --manual
```

## Bridge Issues

### Messaging Platform Not Responding
If your assistant is online but not replying on Discord or Telegram:
1. **Check connection status**:
   ```bash
   artemis status
   ```
2. **Restart the service**:
   ```bash
   artemis discord restart
   ```

## Performance & Logging

### Enable Debug Mode
If you need more detail to solve a complex issue:
```bash
# Increase log verbosity
artemis config set logging.level debug

# Watch logs in real-time
artemis logs tail
```

## FAQ & Further Support
- Check the [FAQ](/help/faq) for general questions.
- Search existing GitHub issues or open a new one with your logs attached.
