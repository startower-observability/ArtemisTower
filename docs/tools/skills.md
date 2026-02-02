---
title: Skills
description: Create custom, hot-reloadable agent capabilities
---

# Skills

Goal: go from **manual task** → **custom automated agent capability** as quickly as possible

Skills are the easiest way to extend Artemis. A skill consists of a JSON definition (the "brain" that tells the LLM how to use it) and a TypeScript handler (the "brawn" that does the work).

## Quick Setup (Beginner)

1. Create a `.json` and `.ts` file in your skills directory.
2. Default directory: `~/.artemis/skills/`.

### Example: Hello World Skill

**1. Define the skill (`hello.json`):**
```json5
{
  "name": "say_hello",
  "description": "Greets the user with a custom message",
  "parameters": {
    "type": "object",
    "properties": {
      "name": { "type": "string" }
    },
    "required": ["name"]
  },
  "handler": "hello-handler.ts"
}
```

**2. Write the logic (`hello-handler.ts`):**
```typescript
export default async function handler(params: { name: string }) {
  return {
    message: `Hello, ${params.name}! I am your Artemis agent.`
  };
}
```

## Verify

Type `/tools` in the `artemis chat` to see your new `say_hello` skill in the list.

## Why it matters

Traditional plugins require a full server restart. Artemis Skills use a specialized hot-reloading engine that watches your files. This allows for a "TDD-like" agent development experience (Tier 3) where you can tweak your skill's logic while chatting with the agent, drastically reducing the development loop.

## Built-in Skill Packs

Artemis includes several "Skill Packs" that are pre-installed:

| Pack | Capabilities |
|:---|:---|
| `coding` | Unit testing, refactoring, and code review |
| `research` | Multi-step information gathering and synthesis |
| `analysis` | CSV/JSON data processing and visualization |

## Skill Directory Structure

Organize your skills neatly:
```text
~/.artemis/skills/
├── finance/
│   ├── stock-price.json
│   └── stock-handler.ts
├── productivity/
│   ├── calendar-sync.json
│   └── calendar-handler.ts
└── my-tool.json (flat files also work)
```

## FAQ

**What languages can I use for handlers?**
Artemis currently supports TypeScript and JavaScript via the built-in Deno/Bun runner.

**Can skills call other skills?**
No, for security and to prevent infinite loops, skills are isolated. However, an agent can decide to call multiple skills in sequence.

## Troubleshooting (Quick)

**Skill not loading**
- Check if the `handler` path in the JSON matches your actual `.ts` filename.
- Fix: Ensure the filenames match exactly (case-sensitive on Linux).

**Syntax error in handler**
- Artemis will log errors during the hot-reload process.
- Fix: Run `artemis logs --service registry` to see the compilation error.
