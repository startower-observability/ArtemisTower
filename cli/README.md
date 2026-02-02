# @artemis/cli

Command-line interface for ArtemisTower - Security-first personal AI assistant.

## Installation

```bash
# Recommended: global install with Bun
bun install -g @artemis/cli

# Or with npm
npm install -g @artemis/cli
```

**Requirements:** Bun >= 1.1.0

## Quick Start

```bash
# Initialize configuration
artemis init

# Add authentication (OpenAI, Anthropic, Google)
artemis auth login

# Start chatting
artemis chat
```

## Commands

| Command | Description |
|---------|-------------|
| `artemis init` | Initialize ArtemisTower configuration |
| `artemis start` | Start ArtemisTower services |
| `artemis stop` | Stop ArtemisTower services |
| `artemis status` | Show service status |
| `artemis chat` | Start interactive chat session |
| `artemis auth` | Manage authentication profiles |
| `artemis config` | Manage configuration |
| `artemis models` | Manage and select LLM models |
| `artemis logs` | View logs |
| `artemis whatsapp` | Manage WhatsApp bridge |
| `artemis discord` | Manage Discord bridge |
| `artemis telegram` | Manage Telegram bridge |

## Verify Installation

```bash
artemis --version
artemis status
```

## Development

```bash
# From the monorepo root
cd cli

# Run in development mode
bun run dev

# Build the CLI
bun run build

# Run tests
bun test
```

## License

MIT
