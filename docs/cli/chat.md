---
title: artemis chat
description: Interactive chat with ArtemisTower
---

# `artemis chat`

Engage in a direct, interactive conversation with your AI assistant using your preferred model and provider.

## Synopsis

```bash
artemis chat [options]
```

## Options

| Flag | Description |
|------|-------------|
| --model <id> | Specify the model ID to use for this session |
| --provider <name> | Override the default LLM provider (e.g., openai, anthropic) |
| --system <prompt> | Provide a custom system instruction for the assistant |
| --no-tools | Disable tool-calling capabilities for the session |

## Examples

```bash
# Start a chat with default settings
artemis chat

# Start a chat with a specific model
artemis chat --model gpt-4o

# Switch to Anthropic with Sonnet
artemis chat --provider anthropic --model claude-3-5-sonnet
```

## In-Chat Commands

While in an active chat session, you can use these slash commands:

| Command | Description |
|---------|-------------|
| `/model <name>` | Switch the current model |
| `/clear` | Reset the conversation history |
| `/system <prompt>` | Change the current system instructions |
| `/tools` | List all tools currently available to the agent |
| `/exit` | Terminate the chat session |

## FAQ

**Does this command require internet?**
Yes, unless you are using a locally hosted model via a provider like Ollama.

**Is my conversation history saved?**
Yes. Conversations are stored in the ArtemisTower database and can be retrieved or resumed in other sessions.

## Troubleshooting

**Chat is slow or hanging**
- **Issue**: High latency from the LLM provider.
- **Fix**: Check your internet connection or try switching to a faster model like `gpt-4o-mini` or `gemini-1.5-flash`.

**"Model not found" error**
- **Issue**: The specified model ID is incorrect or not supported by the provider.
- **Fix**: Run `artemis models list` to see a list of available and supported models.
