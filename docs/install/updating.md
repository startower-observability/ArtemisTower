---
title: Updating
description: Keep ArtemisTower up to date with the latest features
---

# Updating

Goal: keep **ArtemisTower up to date**.

## Quick Update (CLI)

If you installed ArtemisTower globally, simply run the install command again:

1. **With Bun**
```bash
bun install -g @artemis/cli
```

2. **With npm**
```bash
npm install -g @artemis/cli
```

## Alternative Methods

### Update from Source
```bash
git pull origin main
bun install
bun run build
```

### Update Docker
```bash
git pull origin main
docker-compose build
docker-compose up -d
```

## Verify

Check that you are running the latest version:

```bash
artemis --version
artemis status
```

## FAQ

**Will my configuration be lost?**
No. Updating the CLI or the source code does not affect your configuration stored in `~/.artemis`.

**How often should I update?**
We recommend updating once a week to get the latest security patches and features.

## Troubleshooting (Quick)

**Permission errors during global update**
- Fix: If using npm, you may need `sudo npm install -g @artemis/cli`. For Bun, ensure your `~/.bun/bin` is writable by your user.

**Database migration errors**
- Fix: If a schema change occurs, run `artemis migrate` (if available) or backup your data and re-initialize.
