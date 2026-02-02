---
title: artemis auth
description: Manage authentication profiles
---

# `artemis auth`

Securely manage your API keys and OAuth tokens for various AI providers.

## Synopsis

```bash
artemis auth <command> [options]
```

## Commands

| Command | Description |
|---------|-------------|
| `login` | Connect a new provider (OpenAI, Anthropic, etc.) |
| `logout` | Revoke and remove credentials for a provider |
| `list` | View all supported and configured providers |
| `status` | Verify the validity of your current credentials |
| `set-default` | Choose which provider to use when none is specified |

## Options

| Flag | Description |
|------|-------------|
| --provider <name> | Target a specific provider for login/logout |
| --manual | Use manual code entry for OAuth (useful for remote servers) |
| --all | Target all providers (used with logout) |

## Examples

```bash
# Log in to OpenAI
artemis auth login --provider openai

# Log in to Antigravity via OAuth
artemis auth login --provider antigravity

# Check if credentials are still valid
artemis auth status

# Set Anthropic as the primary provider
artemis auth set-default anthropic
```

## FAQ

**Where are my API keys stored?**
Credentials are encrypted and stored in your operating system's secure keychain (e.g., macOS Keychain, Windows Credential Manager).

**Does ArtemisTower have access to my keys?**
The keys are only used locally by the ArtemisTower services to authenticate requests to the respective AI providers. They are never sent to our servers.

## Troubleshooting

**OAuth browser doesn't open**
- **Issue**: The CLI cannot find a default browser to open the authentication link.
- **Fix**: Use the `--manual` flag to get a URL that you can copy and paste into any browser manually.

**"Invalid API Key" error**
- **Issue**: The provider rejected the key you entered.
- **Fix**: Double-check the key on the provider's dashboard (e.g., OpenAI Platform) and re-run `artemis auth login --provider <name>`.

**Keychain access error on Linux**
- **Issue**: `libsecret` or a similar library is missing.
- **Fix**: Ensure you have a secret service installed (like `gnome-keyring` or `kwallet`) and that `libsecret-1-dev` is installed.
