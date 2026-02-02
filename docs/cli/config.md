---
title: artemis config
description: Manage configuration
---

# `artemis config`

Fine-tune your ArtemisTower instance by viewing and modifying the underlying configuration settings.

## Synopsis

```bash
artemis config <command> [options]
```

## Commands

| Command | Description |
|---------|-------------|
| `get <key>` | Retrieve the current value of a configuration key |
| `set <key> <value>` | Update a configuration key with a new value |
| `show` | Display the entire configuration object |
| `reset` | Restore settings to their default values |
| `path` | Show the filesystem path to the `config.json` file |
| `edit` | Open the configuration file in your default system editor |

## Options

| Flag | Description |
|------|-------------|
| --json | Output the configuration in raw JSON format |
| --section <name> | Target a specific section (e.g., agent, logging) for reset |

## Examples

```bash
# Check the current model
artemis config get agent.model

# Change the logging level
artemis config set logging.level debug

# Reset only the agent settings
artemis config reset --section agent

# Open the config file directly
artemis config edit
```

## FAQ

**Where is the configuration file located?**
By default, it is stored at `~/.artemis/config.json`. You can see the exact path by running `artemis config path`.

**Do changes take effect immediately?**
Most changes require a restart of the services. Run `artemis stop` followed by `artemis start` to apply new settings.

**How do I handle nested keys?**
Use dot notation to access nested properties, such as `bridges.discord.token`.

## Troubleshooting

**"Key not found" error**
- **Issue**: You are trying to get or set a key that doesn't exist in the schema.
- **Fix**: Run `artemis config show` to see the valid structure and keys.

**Changes are not being saved**
- **Issue**: Permission issues or the file is being held by another process.
- **Fix**: Ensure you have write permissions to the `~/.artemis/` directory.

**Artemis fails to start after config edit**
- **Issue**: Syntax error in `config.json` (e.g., missing comma or bracket).
- **Fix**: Run `artemis config reset` to restore defaults, or use `artemis config edit` to fix the JSON syntax.
