---
title: ArtemisTower
description: Security-first personal AI assistant platform
---

# ArtemisTower

Goal: go from **zero** → **first working chat** as quickly as possible.

## Start here

* **New install from zero:** [Getting Started](/start/getting-started)
* **Guided setup (recommended):** [Quickstart](/start/quickstart)
* **Open the dashboard (local):** [http://127.0.0.1:8080/](http://127.0.0.1:8080/)

## Quick start

1. Install: `bun install -g @artemis/cli`
2. Initialize: `artemis init`
3. Authenticate: `artemis auth login --provider openai`
4. Chat: `artemis chat`

### Verify
Check your setup status:
```bash
artemis status
```

## How it works

ArtemisTower uses a 5-tier **Citadel + Sentinel** architecture to ensure maximum isolation and security.

| Tier | Component | Function |
|------|-----------|----------|
| 1 | Channel Bridges | Platform connections (WhatsApp, Discord, Telegram) |
| 2 | Message Bus + Gateway | IPC communication + security checkpoint |
| 3 | Orchestrator | Session management + agent coordination |
| 4 | Sandbox | Isolated tool execution (Deno) |
| 5 | Secure Foundation | Vault, Event Store, Memory |

<Card title="Deep Dive into Architecture" icon="diagram-project" href="/concepts/architecture">
  Learn about each tier and how they work together
</Card>

## Features (high level)

* **Security First**: AES-256-GCM encryption with OS Keychain integration, PII protection, and sandboxed Deno execution.
* **4-Layer Memory System**: Short-term, Working, Long-term, and Episodic memory for deep, persistent context.
* **Multi-Agent Architecture**: Parallel execution with specialized Main, Coder, and Researcher agents.
* **Universal Connectivity**: Native support for OpenAI, Anthropic, Google, and Antigravity LLMs.
* **Multi-Platform**: Cross-platform support (Windows, Linux, macOS, Docker) and multi-channel (WhatsApp, Discord, Telegram).

## Docs

<CardGroup cols={2}>
  <Card title="Installation" icon="download" href="/start/getting-started">
    Step-by-step guide to installing ArtemisTower.
  </Card>
  <Card title="CLI Reference" icon="terminal" href="/cli">
    Master the `artemis` command-line interface.
  </Card>
  <Card title="Channels" icon="comments" href="/channels">
    Connect WhatsApp, Discord, and Telegram.
  </Card>
  <Card title="Skills System" icon="bolt" href="/skills">
    Extend your assistant with hot-reloadable skills.
  </Card>
</CardGroup>

## FAQ

**Where are my secrets stored?**
Secrets are encrypted with AES-256-GCM and stored securely using your OS Keychain (via Keytar).

**Is my data sent to the cloud?**
Only the context required for LLM processing is sent to your provider. ArtemisTower automatically redacts 15+ types of PII before transmission.

**What is the Citadel + Sentinel design?**
It's our security-first architecture that separates untrusted input (Sentinel) from the core logic and data (Citadel) via a secure gateway.
