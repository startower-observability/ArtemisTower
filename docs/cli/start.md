---
title: artemis start
description: Start ArtemisTower services
---

# `artemis start`

Launch the core services and messaging bridges to bring your ArtemisTower instance online.

## Synopsis

```bash
artemis start [options]
```

## Options

| Flag | Description |
|------|-------------|
| --services | Start only the core background services (Gateway, Orchestrator, Agent) |
| --bridges | Start only the messaging bridges |
| --whatsapp | Start the WhatsApp bridge |
| --discord | Start the Discord bridge |
| --telegram | Start the Telegram bridge |
| --detach | Run services in the background (experimental) |

## Examples

```bash
# Start everything
artemis start

# Start only the core services
artemis start --services

# Start specific messaging bridges
artemis start --whatsapp --discord
```

## FAQ

**Do I need to keep the terminal open?**
By default, yes. If you want to keep it running in the background, consider using a process manager like `pm2` or a terminal multiplexer like `tmux`.

**How do I verify that services are running?**
You can run `artemis status` in a separate terminal to see the health of all active services.

## Troubleshooting

**Port already in use**
- **Issue**: A service cannot start because its port (e.g., 3000) is occupied.
- **Fix**: Run `artemis status` to see if Artemis is already running. If not, check for other processes using the port and kill them, or change the port in `artemis config`.

**Bridge fails to connect**
- **Issue**: WhatsApp, Discord, or Telegram fails to initialize.
- **Fix**: Verify your credentials with `artemis config show` and check for specific error details in the logs using `artemis logs tail`.
