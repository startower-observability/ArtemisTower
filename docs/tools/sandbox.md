---
title: Sandbox
description: Safe and isolated tool execution using Deno
---

# Sandbox

Goal: go from **risky code execution** → **isolated, permission-locked environment** as quickly as possible

Artemis uses Deno-based isolates to ensure that any code executed by the agent (via the `shell` tool or custom Skills) is strictly contained.

## Quick Setup (Beginner)

1. The sandbox is enabled by default for all tools.
2. Configure `allowedPaths` to give the agent access to specific folders.

Minimal config (`config.json5`):
```json5
{
  "sandbox": {
    "preset": "restricted",
    "timeout": 30000, // 30 seconds
    "maxMemory": "512M",
    "allowedPaths": ["/tmp/artemis", "./projects"]
  }
}
```

## Verify

Try to run a "forbidden" command via the chat:
```text
/run shell "cat /etc/passwd"
```
The agent should report a permission error or be blocked by the sandbox.

## Why it matters

Allowing an AI to run code on your machine is a major security risk. The Artemis Sandbox (Tier 1) provides a "Blast Radius" control. Even if an agent is tricked into running a malicious script, it cannot access your SSH keys, delete system files, or send data to an unauthorized network unless you explicitly allow it, upholding the "Citadel" security principle.

## Permission System

Artemis maps Deno's granular permissions to your configuration:

| Permission | config.json5 Key | Description |
|:---|:---|:---|
| Read | `allowedPaths` | Restrict which files can be read |
| Write | `writablePaths` | Restrict which files can be modified |
| Network | `allowedDomains` | Whitelist specific APIs (e.g., `github.com`) |
| Subprocess | `allowedBinaries` | List allowed shell commands (e.g., `git`, `npm`) |

## Resource Limits

To prevent "denial of service" attacks from runaway scripts, you can cap resource usage:

```json5
{
  "sandbox": {
    "limits": {
      "memory": "1GB",
      "cpu": "50%",
      "fileDescriptors": 100
    }
  }
}
```

## FAQ

**Why Deno instead of Docker?**
Deno isolates are significantly faster to start (milliseconds vs seconds) and provide more granular control over the JavaScript/TypeScript runtime without the overhead of a full container.

**Can I run the sandbox in 'Unsafe' mode?**
Yes, but only for development. Set `preset: "none"` to disable all restrictions. **Never use this in production.**

## Troubleshooting (Quick)

**Tool fails with 'PermissionDenied'**
- The script is trying to access a resource not in your whitelist.
- Fix: Add the required path or domain to the `sandbox` section of your `config.json5`.

**Sandbox crashes on heavy tasks**
- You may have hit the `maxMemory` limit.
- Fix: Increase `sandbox.maxMemory` (e.g., to `1024M`).
