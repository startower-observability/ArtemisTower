---
title: Linux
description: Running ArtemisTower on Linux distributions
---

# Linux

Goal: go from **Terminal** → **hardened Linux AI assistant** as quickly as possible

ArtemisTower thrives on Linux, supporting systemd for service management and Unix Sockets for high-performance IPC.

## Prerequisites

### 1. Install Bun
```bash
curl -fsSL https://bun.sh/install | bash
```

### 2. Install Native Dependencies
Artemis requires `libsecret` for secure key storage.

```bash
# Ubuntu/Debian
sudo apt-get install git libsecret-1-dev build-essential

# Fedora
sudo dnf install git libsecret-devel

# Arch
sudo pacman -S git libsecret
```

## Installation

```bash
# Clone and install
git clone https://github.com/artemis-tower/artemis-tower.git
cd artemis-tower
bun install

# Initialize
artemis init
```

## Service Management (systemd)

Create a service file at `/etc/systemd/system/artemis.service`:

```ini
[Unit]
Description=ArtemisTower AI Assistant
After=network.target

[Service]
Type=simple
User=artemis
WorkingDirectory=/opt/artemis-tower
ExecStart=/usr/local/bin/artemis start
Restart=on-failure

[Install]
WantedBy=multi-user.target
```

## Why it matters

Linux is the backbone of secure infrastructure. By integrating with `libsecret` (Tier 0), we ensure your API keys are never stored in plain text on disk, even if the server's filesystem is compromised.

## FAQ

**Can I run this on a headless server?**
Yes. Use `artemis auth login --manual` if you cannot open a browser for OAuth flows.

**Where are the logs stored?**
Standard logs go to `~/.artemis/logs/`. If using systemd, use `journalctl -u artemis`.

## Troubleshooting (Quick)

**Socket Permission Denied**
- The Unix socket at `/tmp/artemis-bus.sock` may have incorrect permissions.
- Fix: Run `chmod 660 /tmp/artemis-bus.sock` or ensure the user is in the correct group.

**Keyring Not Found**
- On headless servers, a GUI keyring may not be active.
- Fix: Artemis will automatically fall back to an encrypted local file. Ensure you set a strong master password when prompted.
