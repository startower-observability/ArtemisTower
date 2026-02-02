---
title: Tools & Skills
description: Expand your agent's capabilities with tools, skills, and MCP
---

# Tools & Skills

Goal: go from **limited chat AI** → **fully autonomous agent with filesystem and web access** as quickly as possible

Artemis agents are designed to interact with the real world. By configuring tools and skills, you enable your agent to read files, search the web, and even execute code within a secure environment.

<CardGroup cols={2}>
  <Card title="Tool Registry" icon="toolbox" href="/tools/registry">
    Management and registration of all agent capabilities
  </Card>
  <Card title="Built-in Tools" icon="wrench" href="/tools/built-in">
    Core filesystem and web tools included by default
  </Card>
  <Card title="Skills" icon="wand-magic-sparkles" href="/tools/skills">
    Define custom, hot-reloadable tools using JSON
  </Card>
  <Card title="MCP" icon="plug" href="/tools/mcp">
    Connect to the global ecosystem of MCP servers
  </Card>
  <Card title="Sandbox" icon="shield" href="/tools/sandbox">
    How Artemis keeps your system safe during execution
  </Card>
</CardGroup>

## Quick Setup (Beginner)

1. View your available tools: `artemis chat` and type `/tools`.
2. Enable a built-in tool like `web_search` by adding an API key to your config.

Minimal config (`config.json5`):
```json5
{
  "tools": {
    "web_search": {
      "enabled": true,
      "provider": "tavily",
      "apiKey": "tvly-..."
    }
  }
}
```

## Verify

Run the status command to see which tool subsystems are active:
```bash
artemis status --service agent
```

## Why it matters

The power of an agent lies in its ability to take action. Artemis separates capabilities into three layers:
1. **Built-in Tools**: Hard-coded, high-performance core functions.
2. **Skills**: Flexible, TypeScript-based logic that can be updated without a restart.
3. **MCP**: Standardized external connections, allowing you to plug into 3rd-party services instantly.

This modularity (Tier 3) ensures that you can grant your agent exactly the amount of power it needs while keeping the core system isolated and secure.

## FAQ

**Do I need to restart Artemis after adding a skill?**
No. Skills are hot-reloadable. Once you save the file in `~/.artemis/skills/`, the agent sees it immediately.

**Are tools safe to use?**
Yes. All non-trivial tools (like `shell` or custom skills) run inside a Deno sandbox with strictly limited permissions.

## Troubleshooting (Quick)

**Tool not appearing in chat**
- The tool might be disabled in config or has a schema error.
- Fix: Run `artemis verify` to check for configuration errors.

**Tool execution timed out**
- Complex operations might exceed the default 30s limit.
- Fix: Increase `sandbox.timeout` in your `config.json5`.
