---
title: Tool Registry
description: Centralized management for all agent tools and skills
---

# Tool Registry

Goal: go from **manual tool selection** → **dynamic, automated capability discovery** as quickly as possible

The Tool Registry is the central nervous system of ArtemisTower's extensibility. It indexes every available capability—from built-in file operations to remote MCP servers—and provides them to the agent during the reasoning loop.

## Quick Setup (Beginner)

1. No manual setup is required for the Registry itself.
2. It automatically scans your `config.json5` and `skills` directory on startup.

## Verify

List all tools currently registered and their source:
```bash
artemis tools list
```

## Why it matters

A single agent might have access to 50+ tools. The Registry ensures that tools are only exposed to the agent if they pass validation and security checks. It also handles **versioning**, allowing you to run multiple versions of a skill side-by-side for testing, ensuring high reliability (Tier 3).

## Registration Flow

The registry builds its list from three primary sources:

```mermaid
graph TD
    Registry[Tool Registry] --> BuiltIn[Built-in Tools]
    Registry --> Skills[Skills Directory]
    Registry --> MCP[MCP Servers]
    
    Agent[Agent] --> Registry
    Registry --> Sandbox[Sandbox Execution]
```

### 1. Built-in Registration
Core tools are registered automatically at startup. These are defined in the `@artemis/core` package.

### 2. Skill Loading
The Registry watches the `~/.artemis/skills/` folder. Any valid `.json` + `.ts` pair is automatically registered as a new tool.

### 3. MCP Discovery
Upon connecting to an MCP server, the Registry queries the server for its list of tools and maps them into the Artemis ecosystem.

## Tool Definition

Every tool in the registry follows a strict interface:

```typescript
interface ToolDefinition {
  name: string;
  description: string;
  parameters: JSONSchema; // Used to tell the LLM how to call it
  handler: ToolHandler;   // The actual code that runs
  metadata: {
    riskLevel: 'low' | 'medium' | 'high';
    requiresApproval: boolean;
  }
}
```

## FAQ

**Can I hide specific tools from the agent?**
Yes. You can disable tools in the `config.json5` or use the `metadata.hidden` flag in a skill definition.

**How does the agent know which tool to use?**
The Registry provides the `description` and `parameters` (as JSON Schema) to the LLM. The LLM then chooses the best tool based on the user's request.

## Troubleshooting (Quick)

**Duplicate tool names found**
- You might have a skill with the same name as a built-in tool or an MCP tool.
- Fix: Rename your custom skill in its `.json` file.

**Registry failed to load skills**
- There is likely a syntax error in one of your skill definitions.
- Fix: Run `artemis verify --service registry` to find the exact file and line number.
