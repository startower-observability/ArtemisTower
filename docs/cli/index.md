---
title: CLI Reference
description: Command-line interface documentation
---

# `artemis`

The primary interface for managing your ArtemisTower instance, providing full control over services, configurations, and AI interactions.

## Synopsis

```bash
artemis <command> [options]
artemis --help
artemis --version
```

## Commands

| Command | Description |
|---------|-------------|
| [init](/cli/init) | Initialize configuration |
| [start](/cli/start) | Start all services |
| [stop](/cli/stop) | Stop all services |
| [status](/cli/status) | Show system status |
| [chat](/cli/chat) | Interactive chat session |
| [models](/cli/models) | List and select models |
| [auth](/cli/auth) | Manage authentication |
| [config](/cli/config) | View and modify configuration |
| [logs](/cli/logs) | View and manage logs |
| [whatsapp](/cli/whatsapp) | Manage WhatsApp bridge |
| [discord](/cli/discord) | Manage Discord bridge |
| [telegram](/cli/telegram) | Manage Telegram bridge |

## Global Options

| Flag | Description |
|------|-------------|
| --help | Show help for a command |
| --version | Show version information |
| --verbose | Enable verbose logging |
| --quiet | Suppress non-essential output |

## FAQ

**How do I install the CLI?**
Install globally with `bun install -g @artemis/cli` or `npm install -g @artemis/cli`.

**Can I run multiple commands at once?**
Commands are generally designed to be run sequentially or as long-running processes (like `start`).

**Where are logs stored?**
Logs are stored in `~/.artemis/logs/`. Use `artemis logs tail` to view them in real-time.

## Troubleshooting

**Command "artemis" not found**
- Ensure you installed globally: `bun install -g @artemis/cli`
- Check that `~/.bun/bin` (or equivalent for npm) is in your PATH
- Try running `which artemis` to verify installation

**Services won't start**
- Run `artemis status` to check current state
- Check logs with `artemis logs tail`
- Ensure configuration exists: `artemis config show`
