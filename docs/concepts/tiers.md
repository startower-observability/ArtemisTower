---
title: The 5 Tiers
description: Deep dive into each architectural tier
---

# The 5 Tiers

ArtemisTower's architecture is organized into 5 distinct tiers, each with specific responsibilities and security boundaries.

## Tier 1: Channel Bridges

**The Moat**

Bridges connect to external messaging platforms and translate messages.

### Characteristics

- **Stateless**: No business logic
- **Isolated**: Separate process per channel
- **Minimal Privileges**: No access to secrets
- **Protocol Translation**: Convert to/from NMF

### Implemented Bridges

| Bridge | Library | Status |
|--------|---------|--------|
| WhatsApp | Baileys | ✅ Complete |
| Discord | discord.js | ✅ Complete |
| Telegram | grammY | ✅ Complete |

### Security

- Bridges cannot access the Vault
- Cannot execute tools
- Cannot see other bridges' data
- Crash isolation (one bridge crash doesn't affect others)

## Tier 2: Message Bus + Gateway

**The Gate**

Central communication hub and security checkpoint.

### Message Bus

- Async IPC via Unix Sockets (Linux/macOS) or Named Pipes (Windows)
- Message types: message, command, response, event, heartbeat, error
- Auto-reconnect with exponential backoff
- Broadcast support for events

### Security Gateway

- **Authentication**: Zero-trust verification
- **Content Scanning**: 20+ prompt injection patterns
- **PII Stripping**: Detects and redacts 15+ PII types
- **Rate Limiting**: Token bucket per user/channel
- **Validation**: Zod schema validation

## Tier 3: Orchestrator

**The Keep**

Session management and agent coordination.

### Session Manager

- User session isolation
- Encrypted session state
- Timeout management
- Priority queue routing

### Agent Coordination

- Plan-Execute-Evaluate loop
- Multi-agent pool (Main, Coder, Researcher)
- Parallel task execution
- Result synthesis

## Tier 4: Sandbox

**The Workshop**

Isolated execution environment for tools.

### Deno Isolates

- Separate V8 isolate per execution
- Permission controls:
  - `--allow-read`: Filesystem read
  - `--allow-write`: Filesystem write
  - `--allow-net`: Network access
  - `--allow-env`: Environment variables
  - `--allow-run`: Subprocess execution
- Path whitelisting/blacklisting
- Execution timeouts

### Sandbox Pool

- Configurable concurrency
- Resource limits
- Presets: RESTRICTED (default), TRUSTED

## Tier 5: Secure Foundation

**The Vault**

Core security and persistence layer.

### Vault

Secret management with hybrid approach:

1. **OS Keychain** (preferred): Keytar integration
   - macOS Keychain
   - Windows Credential Manager
   - Linux Secret Service
2. **Encrypted File** (fallback): AES-256-GCM with PBKDF2

### Event Store

- SQLite-based immutable log
- Cryptographic hash chain
- Event categorization
- Query methods for audit

### Memory System

4-layer architecture:

| Layer | Storage | Purpose |
|-------|---------|---------|
| Short-Term | RAM | Immediate context |
| Working | SQLite | Session transcripts |
| Long-Term | Vector + Graph | Semantic knowledge |
| Episodic | Event Store | Full history |
