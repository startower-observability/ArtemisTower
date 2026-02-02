---
title: Agent Loop
description: Plan-Execute-Evaluate agentic reasoning
---

# Agent Loop

ArtemisTower uses a Plan-Execute-Evaluate (PEE) loop for structured reasoning.

## Overview

```mermaid
graph TD
    Input[User Message] --> Plan[Plan Phase]
    Plan --> Execute[Execute Phase]
    Execute --> Evaluate[Evaluate Phase]
    Evaluate -->|Retry| Plan
    Evaluate -->|Success| Output[Response]
```

## Plan Phase

Before executing, the agent creates a structured plan.

### Planning Process

1. Analyze user request
2. Identify required tools
3. Break into subtasks
4. Assess risks
5. Generate execution plan

### Plan Structure

```typescript
interface Plan {
  goal: string;
  steps: PlanStep[];
  estimatedComplexity: 'low' | 'medium' | 'high';
  requiredTools: string[];
}

interface PlanStep {
  id: string;
  action: string;
  tool?: string;
  dependencies: string[];
  expectedOutput: string;
}
```

## Execute Phase

The agent executes the plan step by step.

### Execution Flow

1. Select next step from plan
2. Prepare tool inputs
3. Execute tool in sandbox
4. Capture results
5. Update context
6. Proceed to next step

### Tool Execution

```typescript
// Tools are executed through the registry
const result = await toolRegistry.execute({
  name: 'read_file',
  input: { path: '/path/to/file' },
  context: executionContext
});
```

## Evaluate Phase

After execution, the agent evaluates results.

### Evaluation Checks

- Did the tool succeed?
- Does the output match expectations?
- Are there errors to handle?
- Is the goal achieved?

### Self-Correction

On failure, the agent:

1. Analyzes the error
2. Adjusts the plan
3. Retries with modifications
4. Falls back to simpler approach

```typescript
if (result.success) {
  return synthesizeResponse(results);
} else {
  const adjustedPlan = await adjustPlan(plan, error);
  return execute(adjustedPlan, retryCount + 1);
}
```

## Configuration

```json
{
  "agent": {
    "planning": {
      "enabled": true,
      "maxRetries": 3
    },
    "evaluation": {
      "selfCorrection": true,
      "maxIterations": 5
    }
  }
}
```

## Example Flow

**User**: "Read the config file and tell me the port setting"

**Plan**:
1. Use `read_file` tool to read config
2. Parse the content
3. Extract port setting
4. Formulate response

**Execute**:
1. `read_file('/app/config.json')` → content
2. Parse JSON
3. Find `port: 3000`

**Evaluate**:
- Tool succeeded ✓
- Port found ✓
- Goal achieved ✓

**Response**: "The port setting is 3000"
