---
title: Getting Started
description: Start using ArtemisTower in minutes
---

# Getting Started

Goal: go from **zero** → **first working chat** as quickly as possible.

## 0) Prerequisites
- **Bun** >= 1.1.0
- **Git** for version control
- An **API key** (OpenAI, Anthropic, or Google)

## 1) Install the CLI
Install the Artemis CLI globally to manage your tower from anywhere.
```bash
bun install -g @artemis/cli
# or: npm install -g @artemis/cli
```

## 2) Initialize
Create your local configuration environment.
```bash
artemis init
```
This creates your base configuration at `~/.artemis/config.json5`.

## 3) Add Authentication
Securely store your provider credentials.
```bash
# For OpenAI
artemis auth login --provider openai

# For Anthropic
artemis auth login --provider anthropic
```

## 4) Start Chatting
Launch the interactive agent loop.
```bash
artemis chat
```

## 5) Verify
Ensure all systems are operational.
```bash
artemis status
artemis health
```

## FAQ

**Where is my data stored?**
All secrets are stored in your OS Keychain (via Keytar) or an encrypted local vault. Conversations stay on your machine in a local SQLite database.

**Can I use multiple providers?**
Yes. You can log in to multiple providers and switch between models using `artemis models`.

## Troubleshooting (Quick)

**Command 'artemis' not found**
- Your global bin directory might not be in your PATH.
- Fix: Add the Bun/NPM global bin path to your shell profile (.bashrc/.zshrc).

**API Key Rejected**
- The provider returned a 401 Unauthorized error.
- Fix: Run `artemis auth login --provider [name]` again to update your key.
