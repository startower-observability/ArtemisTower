---
title: Available Models
description: Complete model reference
---

# Available Models

Goal: select and configure the right LLM model for your tasks.

ArtemisTower supports a wide range of models across different providers.

## Quick Setup

1. Run `artemis models list` to see available models.
2. Choose a model based on your requirements (speed, quality, context).
3. Use `artemis models set [model-id]` to configure your default.

## Auth Commands

Before you can use a model, you must authenticate with its provider:

```bash
# Example: Authenticate with OpenAI to use GPT models
artemis auth login --provider openai
```

## Model Selection

Use the CLI to manage your active models:

```bash
# List all models available from authenticated providers
artemis models list

# Set the primary model for the agent
artemis models set claude-3-5-sonnet

# Switch model during an active chat session
/model gpt-4o
```

## Sample Config

Models are configured in the `agent` section of your configuration file.

```json5
{
  "agent": {
    "model": "claude-3-5-sonnet",
    "maxTokens": 4096,
    "temperature": 0.7,
  }
}
```

## Verify

Verify your current model configuration:

```bash
artemis status
```

## FAQ

**Q: Which model is best for coding?**
A: `claude-3-5-sonnet` and `gpt-4o` are currently highly recommended for coding tasks.

**Q: How do I use a model with a long context window?**
A: `gemini-1.5-pro` offers up to 2M tokens, while `claude-3-5-sonnet` offers 200K.

## Troubleshooting

### Model not listed
If a model isn't appearing in `artemis models list`, ensure you are logged into the corresponding provider using `artemis auth login`.

### "Model not found" error
Double-check the model ID spelling. Use `artemis models list` to copy the exact ID.
