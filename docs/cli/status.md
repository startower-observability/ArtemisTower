---
title: artemis status
description: Check ArtemisTower system status
---

# `artemis status`

Get a real-time overview of the health, connectivity, and performance of all ArtemisTower components.

## Synopsis

```bash
artemis status [options]
```

## Options

| Flag | Description |
|------|-------------|
| --detailed | Show extended information including PIDs, uptime, and detailed memory usage |
| --json | Output the status report in JSON format for automated monitoring |

## Examples

```bash
# View basic status summary
artemis status

# View detailed technical metrics
artemis status --detailed

# Get JSON output for a dashboard
artemis status --json
```

## FAQ

**What does the "✗ Not configured" status mean?**
It means the service or bridge is disabled in your configuration file or is missing required credentials (like an API token).

**How often does the status update?**
The CLI command provides a snapshot of the current state at the moment of execution.

## Troubleshooting

**Status shows "✗ Stopped" for a running service**
- **Issue**: The status command cannot reach the service.
- **Fix**: Check if the service has crashed or if its port is blocked by a firewall. Use `artemis logs tail` to investigate recent crashes.

**Status command is slow**
- **Issue**: The CLI is timing out while checking bridge connections.
- **Fix**: Verify your internet connection or check if external APIs (like Discord or Telegram) are experiencing downtime.
