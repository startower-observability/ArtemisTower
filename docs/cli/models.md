---
title: artemis models
description: Manage and list available models
---

# `artemis models`

Explore and manage the large language models (LLMs) supported by your ArtemisTower instance.

## Synopsis

```bash
artemis models <command> [options]
```

## Commands

| Command | Description |
|---------|-------------|
| `list` | List all models available through your configured providers |
| `info <model>` | Show detailed specifications for a specific model |
| `suggest` | Receive recommendations based on specific tasks or constraints |

## Options

| Flag | Description |
|------|-------------|
| --provider <name> | Filter the list or suggestion by a specific provider |
| --capability <type> | Filter models by capability (e.g., vision, tools, json) |
| --for <task> | Get suggestions for a task (coding, speed, quality) |

## Examples

```bash
# List all models
artemis models list

# Get details for a specific model
artemis models info gpt-4o

# Get the best model for coding
artemis models suggest --for coding
```

## FAQ

**Why are some models missing?**
Models only appear if their provider (e.g., OpenAI, Anthropic) is authenticated. Run `artemis auth status` to check your connections.

**Can I use custom models?**
Yes, if you configure a compatible provider like Ollama or a custom OpenAI-compatible endpoint in `artemis config`.

## Troubleshooting

**"No models found"**
- **Issue**: No providers are configured or have valid API keys.
- **Fix**: Run `artemis auth login` to set up at least one provider.

**Model info shows "Unknown context window"**
- **Issue**: The local metadata for that model is incomplete.
- **Fix**: This usually doesn't affect functionality, but you can try `artemis models list --refresh` (if available) to update metadata.
