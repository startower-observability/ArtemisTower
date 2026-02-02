---
title: Docker Deployment
description: Production-grade containerization for ArtemisTower
---

# Docker Deployment

Goal: go from **source code** → **scalable production cluster** as quickly as possible

Docker is the recommended way to run ArtemisTower in production environments. It provides perfect isolation, easy scaling, and simplified dependency management.

## Quick Start (Production)

```bash
# Clone and prepare
git clone https://github.com/artemis-tower/artemis-tower.git
cd artemis-tower
cp .env.example .env

# Edit .env with your keys, then:
docker-compose up -d
```

## Architecture

Artemis uses a multi-container architecture to ensure high availability:

- **Gateway**: External-facing security proxy.
- **Orchestrator**: Core session and state management.
- **Agent**: LLM interaction and tool coordination.
- **Bridges**: Individual containers for WhatsApp, Discord, etc.

## Resource Management

We recommend setting resource limits in your `docker-compose.yml` to prevent runaway agents from impacting host stability:

```yaml
services:
  agent:
    deploy:
      resources:
        limits:
          cpus: '2.0'
          memory: 2GB
```

## Why it matters

Reproducibility is key to security. By using Docker (Tier 4 isolation), you ensure that the environment where your agent executes is identical to our tested security baselines, minimizing "it works on my machine" vulnerabilities.

## FAQ

**How do I update the containers?**
Run `git pull && docker-compose build && docker-compose up -d`.

**Can I use Docker for development?**
Yes, though running natively with Bun is often faster for hot-reloading.

## Troubleshooting (Quick)

**Containers keep restarting**
- Usually caused by missing environment variables.
- Fix: Run `docker-compose logs` to see the specific startup error.

**Cannot connect to Gateway from host**
- Ensure port `3000` is correctly mapped in your compose file.
- Fix: Check `netstat -tulpn | grep 3000` to see if the port is bound.
