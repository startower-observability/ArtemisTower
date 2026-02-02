---
title: Anthropic
description: Anthropic Claude provider configuration
---

# Anthropic

Goal: configure **Anthropic** as your LLM backend.

Connect ArtemisTower to Anthropic to access Claude 3.5 Sonnet, Opus, and Haiku models.

## Quick Setup

1. **Get your API Key**: Go to [console.anthropic.com/settings/keys](https://console.anthropic.com/settings/keys) and create a new key.
2. **Authenticate**: Run the login command and paste your key.
3. **Set Model**: Choose a Claude model (e.g., `claude-3-5-sonnet`).
4. **Start Chatting**: You are now ready to use Claude.

## Auth Commands

Authenticate with Anthropic using the CLI:

```bash
artemis auth login --provider anthropic
```

## Model Selection

Manage your Anthropic models with these commands:

```bash
# List available Anthropic models
artemis models list --provider anthropic

# Set Claude 3.5 Sonnet as your default model
artemis models set claude-3-5-sonnet
```

## Sample Config

Anthropic configuration in `config.json5`:

```json5
{
  "providers": {
    "anthropic": {
      "enabled": true,
      // API Key is stored securely in the vault
    }
  },
  "agent": {
    "model": "claude-3-5-sonnet"
  }
}
```

## Verify

Confirm your Anthropic connection:

```bash
artemis auth status --provider anthropic
artemis status
```

## FAQ

**Q: Does Claude support vision?**
A: Yes, all Claude 3 and 3.5 models support vision capabilities in ArtemisTower.

**Q: What is the maximum context window?**
A: Claude models support up to 200,000 tokens of context.

## Troubleshooting

### API key rejected
Double-check that you copied the entire key from the Anthropic console. Ensure your account has a positive balance.

### High latency
Claude Opus is significantly slower than Sonnet or Haiku. If speed is an issue, switch to `claude-3-5-sonnet` using `artemis models set claude-3-5-sonnet`.
