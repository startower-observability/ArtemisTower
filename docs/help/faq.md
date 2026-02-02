---
title: FAQ
description: Frequently asked questions about ArtemisTower
---

# FAQ

Goal: go from **confused** → **fully informed** as quickly as possible

Find answers to common questions about security, configuration, and everyday usage of the ArtemisTower platform.

## Why it matters
Transparency is a core tenet of our "Citadel" security model. Understanding how your data is handled and how your agents operate (Tier 2) is essential for maintaining a secure and trustable AI environment.

## General Questions

### What makes ArtemisTower "security-first"?
Unlike most AI platforms, ArtemisTower assumes the environment is hostile. We implement:
- **AES-256-GCM** encryption for all secrets.
- **Deno Sandbox** for all code execution.
- **Security Gateway** for PII stripping and prompt injection detection.

### Which LLMs can I use?
Artemis supports most major providers out of the box:
- OpenAI (GPT-4o, o1)
- Anthropic (Claude 3.5)
- Google (Gemini 1.5 Pro/Flash)
- Antigravity (Privacy-focused Claude access)

## Usage & Configuration

### How do I switch models during a chat?
You can switch mid-conversation using the `/model` command:
```text
/model claude-3-5-sonnet
```
Or start the CLI with a specific model:
```bash
artemis chat --model gpt-4o-mini
```

### How do I connect to MCP servers?
Configure the server in your `config.json5` or use the CLI:
```bash
artemis config set mcp.servers.github.command "npx @modelcontextprotocol/server-github"
```
See the [MCP Guide](/tools/mcp) for more details.

## Privacy & Security

### Is my data shared with third parties?
Only the sanitized prompts are sent to your chosen LLM provider. The **Security Gateway** (Tier 1) automatically strips PII (emails, keys, names) before it leaves your machine.

### Where are my secrets stored?
Artemis integrates with your native OS keychain (macOS Keychain, Windows Credential Manager, or Linux Secret Service) via the `vault` package.

## Troubleshooting

### My WhatsApp session keeps logging out
WhatsApp may disconnect sessions if the service is interrupted or if you are logged in on too many devices.
- **Fix**: Run `artemis whatsapp restart` and re-scan the QR code if prompted.

### How do I reset everything?
To wipe all configuration and start fresh:
```bash
artemis config reset
# Warning: This removes all API keys and session history
```
