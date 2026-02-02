---
title: Platforms
description: Platform-specific installation and optimization guides
---

# Platforms

Goal: go from **codebase** → **running assistant on your preferred OS** as quickly as possible

ArtemisTower is designed to be cross-platform, leveraging Bun and Deno to provide a consistent experience across Windows, Linux, and macOS. Whether you're running a local instance on your laptop or a scaled-out production environment in Docker, we have you covered.

<CardGroup cols={2}>
  <Card title="Windows" icon="windows" href="/platforms/windows">
    Setup for Windows 10/11 and PowerShell
  </Card>
  <Card title="Linux" icon="linux" href="/platforms/linux">
    Guides for Ubuntu, Fedora, and Arch Linux
  </Card>
  <Card title="Docker" icon="docker" href="/platforms/docker">
    Containerized production deployments
  </Card>
</CardGroup>

## Platform Support Matrix

| Platform | Support Level | Secret Storage | IPC Method |
|----------|---------------|----------------|------------|
| **Windows** | Tier 1 | Credential Manager | Named Pipes |
| **Linux** | Tier 1 | Secret Service / Keyring | Unix Sockets |
| **macOS** | Tier 1 | Keychain Access | Unix Sockets |
| **Docker** | Tier 1 | Environment / Volumes | TCP/IP |

## Core Requirements

- **Runtime**: Bun v1.0+ (Required for CLI and Services)
- **Sandbox**: Deno (Required for tool execution)
- **Memory**: 512MB minimum (1GB+ recommended for production)
- **Storage**: 100MB for binaries + SQLite database size

## Quick Installation (Any Platform)

The fastest way to get started is using the `artemis` CLI:

```bash
# Clone the repository
git clone https://github.com/artemis-tower/artemis-tower.git
cd artemis-tower

# Install dependencies and link CLI
bun install
artemis init
```

## Why it matters

Infrastructure should never be a bottleneck for AI. By supporting native platform features (like Windows Named Pipes or Linux systemd), ArtemisTower ensures that your assistant runs with the lowest possible latency and maximum security integration with your host operating system.

## FAQ

**Can I run Artemis on a Raspberry Pi?**
Yes. Artemis fully supports Linux ARM64 architectures. Ensure you have enough RAM (1GB+ recommended for Pi 4/5).

**Does it require an active internet connection?**
Yes, for LLM provider calls. However, core services and local tool execution work offline.

## Troubleshooting (Quick)

**'artemis' command not found**
- Your shell may not have updated its PATH after installation.
- Fix: Restart your terminal or run `source ~/.bashrc` (Linux) / `$env:Path = [System.Environment]::GetEnvironmentVariable("Path","User")` (Windows).

**Permission Denied during install**
- Native modules like `keytar` may require build tools.
- Fix: Ensure you have C++ build tools installed (Xcode on Mac, build-essential on Linux, VS Build Tools on Windows).
