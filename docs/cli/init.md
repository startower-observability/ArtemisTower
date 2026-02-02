---
title: artemis init
description: Initialize ArtemisTower configuration
---

# `artemis init`

Set up your ArtemisTower environment by generating default configuration files and initializing the local database.

## Synopsis

```bash
artemis init [options]
```

## Options

| Flag | Description |
|------|-------------|
| --force | Overwrite existing configuration files |
| --path <dir> | Specify a custom directory for configuration (default: ~/.artemis) |

## Examples

```bash
# Initialize with default settings
artemis init

# Re-initialize and overwrite existing config
artemis init --force
```

## FAQ

**What files are created during initialization?**
It creates `config.json`, `secrets.json`, and initializes the SQLite database (`artemis.db`) in the `~/.artemis/` directory.

**Can I run this multiple times?**
Yes. However, it will protect your existing configuration unless you explicitly use the `--force` flag.

## Troubleshooting

**Permission denied when creating directory**
- **Issue**: The CLI cannot create the `~/.artemis` folder.
- **Fix**: Ensure you have write permissions to your home directory or provide a custom path with `--path`.

**Database initialization failed**
- **Issue**: SQLite could not be initialized.
- **Fix**: Check if you have `sqlite3` installed or if the disk is full.
