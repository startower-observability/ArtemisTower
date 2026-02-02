---
title: artemis stop
description: Stop ArtemisTower services
---

# `artemis stop`

Gracefully shut down running ArtemisTower services and messaging bridges.

## Synopsis

```bash
artemis stop [options]
```

## Options

| Flag | Description |
|------|-------------|
| --all | Stop all services and messaging bridges |
| --services | Stop only the core background services |
| --bridges | Stop only the messaging bridges |
| --force | Terminate processes immediately without graceful shutdown |

## Examples

```bash
# Stop all core services
artemis stop

# Stop everything, including messaging bridges
artemis stop --all

# Force stop services immediately
artemis stop --force
```

## FAQ

**Does stopping services lose my data?**
No. ArtemisTower performs a graceful shutdown by default, ensuring all active sessions and state data are saved to the database.

**What is the difference between `stop` and `stop --all`?**
`artemis stop` typically targets the core orchestrator and gateway. Using `--all` ensures that external bridges (WhatsApp, Discord, etc.) are also disconnected and shut down.

## Troubleshooting

**Service is stuck or "zombie" process remains**
- **Issue**: A service process won't respond to the standard stop command.
- **Fix**: Use `artemis stop --force` to send a termination signal. If that fails, identify the PID with `artemis status` and use your OS `kill` command.

**Bridges still showing as online after stop**
- **Issue**: Messaging platforms still see the bot as active.
- **Fix**: Use `artemis stop --all` to ensure bridge connections are explicitly closed.
