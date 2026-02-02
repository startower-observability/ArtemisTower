---
title: MCP (Model Context Protocol)
description: Connect Artemis to the global ecosystem of AI tools
---

# MCP (Model Context Protocol)

Goal: go from **isolated agent** → **connected ecosystem** as quickly as possible

Artemis fully supports the Model Context Protocol (MCP), allowing you to instantly add tools for GitHub, Google Drive, Postgres, and hundreds of other services without writing any code.

## Quick Setup (Beginner)

1. Find an MCP server you want to use (e.g., from the [MCP Registry](https://modelcontextprotocol.io)).
2. Add it to your `config.json5`.

Example config for Filesystem MCP:
```json5
{
  "mcp": {
    "servers": {
      "filesystem": {
        "command": "npx",
        "args": ["@modelcontextprotocol/server-filesystem", "/Users/me/projects"]
      }
    }
  }
}
```

## Verify

Check if the MCP server is connected:
```bash
artemis mcp list
```

## Why it matters

MCP is the "USB port" for AI models. Instead of writing custom integrations for every service, Artemis acts as an **MCP Client**, allowing it to speak to any **MCP Server**. This architecture (Tier 3) ensures that your agent can always use the latest tools developed by the community without waiting for platform updates.

## Supported Modes

Artemis can operate in two MCP modes:

| Mode | Role | Use Case |
|:---|:---|:---|
| **Client** | Receiver | Artemis uses tools provided by external servers (GitHub, DBs). |
| **Server** | Provider | Artemis exposes its own tools/memory to other AI applications. |

## Transports

Artemis supports the following transport protocols:
- **stdio**: Best for local tools running on your machine (e.g., `npx`).
- **SSE (HTTP)**: Best for remote tools or cloud-hosted services.

## Using Artemis as an MCP Server

Expose your Artemis instance to other tools (like Claude Desktop or IDEs):
```bash
artemis mcp serve --port 3003
```

## FAQ

**Does MCP replace Skills?**
No. Skills are better for custom, local logic you want to write yourself. MCP is better for connecting to established 3rd-party services.

**Are MCP tools sandboxed?**
MCP tools run in the environment provided by the MCP server. If you run a local MCP server via `stdio`, it has the permissions of that process. Use caution when connecting to untrusted servers.

## Troubleshooting (Quick)

**MCP Server fails to start**
- Usually caused by a missing dependency (like `npx` or `python`).
- Fix: Ensure the `command` in your config is available in your system path.

**Tools aren't showing up**
- The MCP server might have crashed or has an invalid configuration.
- Fix: Check the logs with `artemis logs --service mcp`.
