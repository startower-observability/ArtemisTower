---
title: Help
description: Support and diagnostics for ArtemisTower
---

# Help

Goal: go from **stuck** → **successful AI operations** as quickly as possible

ArtemisTower is designed to be self-healing, but when things go wrong, we provide the tools to get you back on track. This section contains quick diagnostics, common issues, and a comprehensive FAQ.

<CardGroup cols={2}>
  <Card title="Troubleshooting" icon="wrench" href="/help/troubleshooting">
    Step-by-step solutions for common issues
  </Card>
  <Card title="FAQ" icon="question" href="/help/faq">
    Answers to frequently asked questions
  </Card>
</CardGroup>

## Quick Diagnostics

Run these commands to immediately check the health of your system:

```bash
# Check overall system and service status
artemis status

# View the most recent logs across all services
artemis logs tail

# Verify your authentication and provider status
artemis auth status
```

## Getting Support

- **GitHub Issues**: The best place to report bugs or request new features.
- **Documentation**: Use the search bar above to find specific configuration guides.

## Why it matters

AI infrastructure can be complex. Having clear, actionable diagnostics (Tier 3) ensures that you can resolve issues yourself without needing to wait for community support, maintaining the availability of your agents and the security of your data.

## FAQ

**Where are my configuration files?**
Most configuration is stored in `~/.artemis/config.json5`.

**How do I update the CLI?**
Run `bun install -g @artemis/cli` or `npm install -g @artemis/cli`.

## Troubleshooting (Quick)

**Agent not responding**
- The agent service might be stopped or your API key is invalid.
- Fix: Run `artemis status` followed by `artemis auth login` if needed.

**Bridge disconnected**
- Messaging platforms like WhatsApp periodically rotate session tokens.
- Fix: Run `artemis <platform> restart` (e.g., `artemis whatsapp restart`).
