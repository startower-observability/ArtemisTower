---
title: Package Registry
description: Detailed breakdown of the ArtemisTower monorepo
---

# Package Registry

Goal: go from **black box** → **complete architectural understanding** as quickly as possible

ArtemisTower is built as a high-performance Bun monorepo. Each package is designed for maximum modularity and testability.

## Core Packages

### `@artemis/core`
The heartbeat of the system. Contains shared types, error handling primitives, and the base configuration schema.

### `@artemis/vault`
Handles the "Tier 0" security layer. It manages AES-256-GCM encryption and integrates with native OS keychains via Keytar.

### `@artemis/memory`
Implements the 4-layer memory system (Short-term, Working, Long-term, Episodic).

## Service Packages

### `gateway`
The security-first proxy that handles all incoming traffic, PII stripping, and rate limiting.

### `orchestrator`
The central brain that manages multi-agent coordination and session persistence.

## Why it matters

A modular codebase prevents "spaghetti security." By isolating sensitive logic (like encryption) into dedicated packages, we can audit and harden individual components without needing to review the entire 100k+ line codebase for every change.

## FAQ

**How do I create a new package?**
Use the internal generator: `artemis generate package <name>`.

**Which package should I use for custom business logic?**
Most custom logic belongs in a [Skill](/tools/skills), not a core package. Only modify core packages if you are changing platform behavior.

## Troubleshooting (Quick)

**Circular Dependency Errors**
- Often caused by two packages importing each other's types.
- Fix: Move shared types into `@artemis/core`.

**Missing Build Artifacts**
- Some packages require a build step before they can be imported.
- Fix: Run `bun run build` from the repository root.
