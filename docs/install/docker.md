---
title: Docker
description: Run ArtemisTower in Docker containers
---

# Docker

Goal: get **ArtemisTower running in Docker** for isolation and easy deployment.

## Quick Setup

1. **Clone the repository**
```bash
git clone https://github.com/artemis-tower/artemis-tower.git
cd artemis-tower
```

2. **Configure environment**
```bash
cp .env.example .env
# Edit .env with your API keys
```

3. **Start services**
```bash
docker-compose up -d
```

## Verify

Check the health of your containers and the system status:

```bash
docker-compose ps
artemis status
```

## Alternative Profiles

ArtemisTower supports different service profiles:

```bash
# Start with WhatsApp bridge
docker-compose --profile whatsapp up -d

# Start all bridges (Discord, Telegram, WhatsApp)
docker-compose --profile bridges up -d
```

## FAQ

**Where is my data stored?**
Data is persisted in Docker volumes: `artemis-data`, `artemis-config`, and `artemis-sessions`.

**How do I see logs?**
Use `docker-compose logs -f` to tail logs from all services.

## Troubleshooting (Quick)

**Containers keep restarting**
- Fix: Check the logs for specific error messages: `docker-compose logs gateway`. Ensure your `.env` file has the required API keys.

**WhatsApp QR code not appearing**
- Fix: Tail the WhatsApp bridge logs specifically: `docker-compose logs -f whatsapp`.
