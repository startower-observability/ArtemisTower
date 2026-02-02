---
title: Prerequisites
description: System requirements and dependencies for ArtemisTower
---

# Prerequisites

Goal: ensure your system is **ready for ArtemisTower**.

## System Requirements

| Requirement | Minimum | Recommended |
|-------------|---------|-------------|
| RAM | 512 MB | 2 GB |
| Storage | 500 MB | 2 GB |
| OS | Windows 10, Linux, macOS | Latest versions |

## Core Dependencies

1. **Runtime**
   - [Bun](https://bun.sh) v1.0+ (Recommended)
   - Or [Node.js](https://nodejs.org) v22+

2. **Version Control**
   - [Git](https://git-scm.com) (Required for source installs and updates)

3. **LLM Provider API Key**
   - An API key from OpenAI, Anthropic, or Google.

## Verify

Check if your environment is ready:

```bash
# Check Bun
bun --version

# Check Git
git --version
```

## FAQ

**Do I need a GPU?**
No. ArtemisTower is designed to connect to cloud LLM providers. Local inference support via Ollama is optional.

**Can I run this on a Raspberry Pi?**
Yes! ArtemisTower is lightweight and runs great on Raspberry Pi 4/5 with Linux.

## Troubleshooting (Quick)

**Bun command not found**
- Fix: Restart your terminal after installing Bun. If it still doesn't work, manually add `~/.bun/bin` to your `PATH`.

**Git is missing on Windows**
- Fix: Install [Git for Windows](https://gitforwindows.org/) and ensure "Add to PATH" is checked during installation.
