# @artemis/skills

Hot-reloadable skill definitions for extending agent capabilities.

## Installation

```bash
bun add @artemis/skills
```

## Features

- JSON Schema validated skills
- Hot-reload on file change
- Built-in skills
- Skill registry
- Prompt contribution

## Usage

### Loading Skills

```typescript
import { SkillLoader } from '@artemis/skills';

// Load from directory
const skills = await SkillLoader.loadFromDirectory('~/.artemis/skills');

// Watch for changes
const watcher = SkillLoader.watch('~/.artemis/skills', (skill) => {
  console.log('Skill updated:', skill.name);
});
```

### Skill Registry

```typescript
import { SkillRegistry, BuiltInSkills } from '@artemis/skills';

const registry = new SkillRegistry();

// Register built-in skills
registry.registerAll(BuiltInSkills);

// Get skill
const coding = registry.get('coding');

// Build prompt contribution
const prompt = registry.buildPromptContribution(['coding', 'debug']);
```

### Creating Skills

```json
{
  "name": "my-skill",
  "version": "1.0.0",
  "description": "My custom skill",
  "parameters": {
    "type": "object",
    "properties": {
      "input": { "type": "string" }
    },
    "required": ["input"]
  },
  "handler": "my-skill-handler.ts"
}
```

## Built-in Skills

| Skill | Description |
|-------|-------------|
| coding | Code generation |
| debug | Debugging |
| research | Information gathering |
| writing | Content writing |
| analysis | Data analysis |
| planning | Task planning |
| creative | Creative tasks |
