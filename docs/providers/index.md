---
title: Providers
description: LLM provider integrations
---

# Providers

Goal: configure and manage LLM providers as your backend for ArtemisTower.

ArtemisTower supports multiple LLM providers through a unified interface.

<CardGroup cols={2}>
  <Card title="OpenAI" icon="openai" href="/providers/openai">
    GPT-4, GPT-4o, o1 models
  </Card>
  <Card title="Anthropic" icon="robot" href="/providers/anthropic">
    Claude 3.5, Claude 3 models
  </Card>
  <Card title="Google" icon="google" href="/providers/google">
    Gemini Pro, Gemini Flash
  </Card>
  <Card title="Antigravity" icon="wand-magic-sparkles" href="/providers/antigravity">
    Claude via Google Cloud
  </Card>
</CardGroup>

## Quick Setup

1. Choose your preferred LLM provider.
2. Obtain an API key or authenticate via OAuth.
3. Run the authentication command.
4. Select your default model.

## Auth Commands

Authenticate with your chosen provider using the CLI:

```bash
# General login
artemis auth login

# Specific provider login
artemis auth login --provider openai
```

## Model Selection

List and set models across all active providers:

```bash
# List all available models
artemis models list

# Set your default model
artemis models set gpt-4o
```

## Sample Config

Configuration is stored in `config.json5`. Providers are managed in the `providers` block.

```json5
{
  "agent": {
    "model": "gpt-4o",
    "provider": "openai",
  },
  "providers": {
    "openai": {
      "enabled": true,
    },
    "anthropic": {
      "enabled": false,
    }
  }
}
```

## Verify

Check the status of your providers and models:

```bash
artemis status
artemis auth status
```

## FAQ

**Q: Can I use multiple providers simultaneously?**
A: Yes, you can authenticate with multiple providers and switch between models using `artemis models set`.

**Q: Where are my API keys stored?**
A: Keys are stored securely in your system's vault (Keychain, Windows Credential Manager, or Secret Service).

## Troubleshooting

### Provider not appearing
Ensure you have run `artemis auth login --provider [name]` successfully. Check `artemis auth status` to verify credentials.

### Model not found
Run `artemis models list` to see all models available for your authenticated providers.
