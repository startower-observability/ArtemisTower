---
title: Reference
description: Technical architecture, API, and package documentation
---

# Reference

Goal: go from **user** → **advanced contributor or integrator** as quickly as possible

This section provides a deep dive into the ArtemisTower internals. Whether you are building a custom bridge, extending the core packages, or integrating our HTTP API into your own dashboard, these references are your definitive guide.

<CardGroup cols={2}>
  <Card title="Package Registry" icon="cube" href="/reference/packages">
    Internal monorepo package structure
  </Card>
  <Card title="HTTP API" icon="code" href="/reference/api">
    REST endpoints for Gateway and Orchestrator
  </Card>
</CardGroup>

## System Architecture

ArtemisTower follows a strict **5-Tier Security Architecture**:

1. **Tier 0 (Vault)**: Hardware-backed secret storage.
2. **Tier 1 (Gateway)**: Edge security and PII scrubbing.
3. **Tier 2 (Orchestrator)**: Session logic and state management.
4. **Tier 3 (Nodes)**: Media and I/O processing.
5. **Tier 4 (Sandbox)**: Isolated execution environments.

## Why it matters

Understanding the reference architecture allows you to maintain the "Citadel" security model. By knowing which package handles which responsibility, you can make informed decisions about where to add features without compromising the platform's safety guarantees.

## FAQ

**Are the internal APIs stable?**
We follow semantic versioning. Packages under `@artemis/*` are considered stable once they reach v1.0.0.

**Can I use the packages independently?**
Yes. Many packages, like `@artemis/vault` and `@artemis/sandbox`, are designed to be used as standalone libraries in other projects.

## Troubleshooting (Quick)

**TypeScript Type Mismatches**
- Ensure all packages in the monorepo are using the same version of `@artemis/core`.
- Fix: Run `bun install` at the root to sync dependencies.

**API Version Conflict**
- The Gateway and Orchestrator must be on compatible versions.
- Fix: Run `artemis version` to verify all services are in sync.
