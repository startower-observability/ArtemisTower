---
title: Antigravity
description: Antigravity (Claude via Google) provider configuration
---

# Antigravity

Goal: configure **Antigravity** as your LLM backend.

Antigravity allows you to access Claude models through Google Cloud infrastructure, providing enterprise-grade reliability and security.

## Quick Setup

1. **Initiate OAuth**: Run the login command.
2. **Authorize**: A browser window will open. Log in with your Google account.
3. **Set Model**: Select a Claude model via the Antigravity provider.
4. **Start Chatting**: You are now authenticated without needing API keys.

## Auth Commands

Authenticate with Antigravity via OAuth:

```bash
# Standard OAuth login
artemis auth login --provider antigravity

# Manual flow for remote environments (SSH)
artemis auth login --provider antigravity --manual
```

## Model Selection

List and set Antigravity models:

```bash
# List models available via Antigravity
artemis models list --provider antigravity

# Set Claude 3.5 Sonnet as your default
artemis models set claude-3-5-sonnet
```

## Sample Config

Antigravity configuration in `config.json5`:

```json5
{
  "providers": {
    "antigravity": {
      "enabled": true,
      // OAuth tokens are managed automatically in the vault
    }
  },
  "agent": {
    "model": "claude-3-5-sonnet",
    "provider": "antigravity"
  }
}
```

## Verify

Check your authentication status:

```bash
artemis auth status --provider antigravity
artemis status
```

## FAQ

**Q: Do I need an Anthropic API key?**
A: No. Antigravity uses your Google Cloud credentials via OAuth to provide access to Claude.

**Q: Is my data shared with Google or Anthropic?**
A: Antigravity follows Google Cloud's enterprise privacy standards. Data residency can be configured in the GCP console.

## Troubleshooting

### OAuth window doesn't open
Use the manual flow: `artemis auth login --provider antigravity --manual`. This will provide a link you can copy-paste into any browser.

### Token expired
ArtemisTower attempts to refresh tokens automatically. If you encounter authentication errors, run `artemis auth login --provider antigravity` again to re-authorize.
