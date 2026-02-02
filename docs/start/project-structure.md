---
title: Project Structure
description: Understanding the ArtemisTower monorepo
---

# Project Structure

Goal: go from **confused** → **architect** as quickly as possible.

## Quick Overview

ArtemisTower uses a **Citadel + Sentinel** architecture. The "Citadel" (Core Packages) stores your secrets and memory, while "Sentinels" (Bridges & Services) handle external communication.

```
artemis-tower/
├── cli/                    # The "artemis" entry point
├── packages/               # Core Packages (The Citadel)
│   ├── core/               # Shared logic & types
│   ├── vault/              # Secret management (Keytar)
│   ├── memory/             # 4-layer context system
│   └── sandbox/            # Secure code execution
├── services/               # Runtime Services
│   ├── gateway/            # Security & PII stripping
│   └── agent/              # The LLM reasoning engine
└── bridges/                # Channel Sentinels
    ├── whatsapp/           # WhatsApp integration
    ├── discord/            # Discord integration
    └── telegram/           # Telegram integration
```

## Why this structure matters

### 1. Security by Isolation
By separating the `vault` and `sandbox` into distinct packages, we ensure that even if a service is compromised, your master keys remain protected by OS-level keychain encryption.

### 2. Multi-Channel Resilience
Bridges are stateless. If your Telegram bridge crashes, your WhatsApp bridge and core agent continue to function without interruption.

### 3. Pluggable Memory
The `memory` package supports SQLite, Vector, and Knowledge Graph layers. This allows you to scale from a simple chat bot to a complex agent with long-term episodic memory.

## Verify

Check if your local tree matches the expected architecture:
```bash
# Verify core package links
artemis doctor --check-structure
```

## FAQ

**Can I add my own bridge?**
Yes. Any process that speaks the Normalized Message Format (NMF) can be added as a bridge in the `bridges/` directory.

**Why use a monorepo?**
It allows for atomic changes across the CLI, core logic, and services while maintaining strict type safety across the entire stack.

## Troubleshooting (Quick)

**Missing 'packages' folder**
- You might be in a sub-directory or have a shallow clone.
- Fix: Ensure you are at the repository root and ran `bun install`.

**Symbolic link errors**
- Bun workspaces rely on symlinks.
- Fix: On Windows, ensure Developer Mode is enabled or run your terminal as Administrator.
