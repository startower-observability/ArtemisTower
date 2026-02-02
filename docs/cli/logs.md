---
title: artemis logs
description: View and manage logs
---

# `artemis logs`

Monitor the health and activity of your ArtemisTower instance through real-time and historical logs.

## Synopsis

```bash
artemis logs <command> [options]
```

## Commands

| Command | Description |
|---------|-------------|
| `show` | Display recent log entries |
| `tail` | Stream new log entries to your terminal as they happen |
| `list` | Show all available log files and their sizes |
| `clear` | Delete old log files to save space |
| `path` | Print the full path to the log directory |

## Options

| Flag | Description |
|------|-------------|
| --service <name> | Filter logs by a specific service (gateway, orchestrator, agent, etc.) |
| --level <name> | Filter by severity (info, warn, error, debug) |
| --lines <n> | Number of recent lines to display (default: 50) |
| --older-than <days> | Target logs older than X days (used with clear) |

## Examples

```bash
# View recent error logs
artemis logs show --level error

# Watch the agent service in real-time
artemis logs tail --service agent

# Clear logs older than a week
artemis logs clear --older-than 7

# Get the log directory path for external analysis
artemis logs path
```

## FAQ

**Are logs automatically rotated?**
Yes, ArtemisTower rotates logs when they reach a certain size. However, it's good practice to run `artemis logs clear` occasionally.

**Can I view logs in a human-readable format?**
By default, the CLI pretty-prints the JSON logs for readability. If you want raw JSON, use the `--raw` flag (if supported).

## Troubleshooting

**Logs are not appearing**
- **Issue**: Logging level might be set too high (e.g., set to `error` while expecting `info`).
- **Fix**: Run `artemis config set logging.level info` and restart services.

**Log directory is taking too much space**
- **Issue**: Historical logs are accumulating.
- **Fix**: Use `artemis logs clear` to remove old logs, or adjust the retention policy in `artemis config`.

**Permission error when reading logs**
- **Issue**: The current user doesn't have read access to the log folder.
- **Fix**: Check permissions on `~/.artemis/logs` and ensure the user running the CLI is the same one that started the services.
