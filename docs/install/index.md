---
title: Install
description: Get ArtemisTower running on your machine
---

# Install

Goal: get **ArtemisTower running** on your machine.

## Quick install (recommended)

The fastest way to get started is by installing the global CLI.

1. **Install with Bun** (Recommended)
```bash
bun install -g @artemis/cli
```

2. **Or with npm**
```bash
npm install -g @artemis/cli
```

## Verify

Ensure everything is set up correctly:

```bash
artemis --version
artemis status
```

## Alternative methods
- [Prerequisites](/install/prerequisites) - System requirements
- [Bun (from source)](/install/bun) - Best for developers
- [Docker](/install/docker) - Containerized deployment

## FAQ

**Is Bun required?**
No, but it is highly recommended for its speed and native support. You can use Node.js v22+ if preferred.

**Where is the configuration stored?**
By default, ArtemisTower stores its configuration in `~/.artemis`.

## Troubleshooting (Quick)

**Command not found after install**
- Fix: Ensure your package manager's bin directory is in your `PATH`.
- For Bun: Add `~/.bun/bin` to your environment variables.
- For npm: Add the output of `npm config get prefix` + `/bin` to your `PATH`.

**Permission denied during install**
- Fix: Avoid using `sudo` with `bun install`. If using npm, you may need `sudo npm install -g @artemis/cli` depending on your system setup.
