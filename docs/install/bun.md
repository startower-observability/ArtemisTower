---
title: Bun (from source)
description: Install and run ArtemisTower from source using Bun
---

# Bun (from source)

Goal: get **ArtemisTower running from source** for development or customization.

## Quick Setup

1. **Clone the repository**
```bash
git clone https://github.com/artemis-tower/artemis-tower.git
cd artemis-tower
```

2. **Install dependencies**
```bash
bun install
```

3. **Initialize configuration**
```bash
artemis init
```

4. **Build and Start**
```bash
bun run build
artemis start
```

## Verify

Ensure your source installation is working correctly:

```bash
artemis --version
artemis status
```

## FAQ

**Why run from source?**
Running from source is ideal if you want to contribute to the project, use the latest development features, or customize the core logic.

**How do I run tests?**
Use `bun test` to run the test suite across all packages.

## Troubleshooting (Quick)

**Native module compilation fails**
- Fix: Ensure you have the necessary build tools installed (e.g., `build-essential` on Linux). Run `bun install --force` to retry the installation.

**Keytar issues on Linux**
- Fix: Install `libsecret-1-dev`:
```bash
sudo apt-get install libsecret-1-dev
bun install --force
```
