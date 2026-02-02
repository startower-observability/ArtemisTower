---
title: OpenAI
description: OpenAI provider configuration
---

# OpenAI

Goal: configure **OpenAI** as your LLM backend.

Connect ArtemisTower to OpenAI to access GPT-4o, o1, and other powerful models.

## Quick Setup

1. **Get your API Key**: Visit [platform.openai.com/api-keys](https://platform.openai.com/api-keys) and create a new secret key.
2. **Authenticate**: Run the login command and paste your key when prompted.
3. **Set Model**: Choose your preferred OpenAI model.
4. **Start Chatting**: You are now ready to use OpenAI.

## Auth Commands

Use the following command to log in to OpenAI:

```bash
artemis auth login --provider openai
```

## Model Selection

You can list and set OpenAI models using these commands:

```bash
# List available OpenAI models
artemis models list --provider openai

# Set gpt-4o as your default model
artemis models set gpt-4o
```

## Sample Config

OpenAI configuration in `config.json5`:

```json5
{
  "providers": {
    "openai": {
      "enabled": true,
      // API Key is stored securely in the vault
      "organization": "org-xxx", // Optional
      "baseUrl": "https://api.openai.com/v1" // Optional
    }
  },
  "agent": {
    "model": "gpt-4o"
  }
}
```

## Verify

Check if OpenAI is correctly configured:

```bash
artemis auth status --provider openai
artemis status
```

## FAQ

**Q: Does ArtemisTower support Azure OpenAI?**
A: Yes. You can configure the `baseUrl` in your config to point to your Azure endpoint.

**Q: How are my keys stored?**
A: They are encrypted and stored in your system's secure vault (e.g., Keychain on macOS, Credential Manager on Windows).

## Troubleshooting

### Authentication failed
Ensure your API key is active and has sufficient credits. Try re-authenticating with `artemis auth login --provider openai`.

### Rate limit reached
If you hit rate limits, OpenAI will return a 429 error. ArtemisTower's circuit breaker will handle basic retries, but you may need to upgrade your OpenAI tier.
