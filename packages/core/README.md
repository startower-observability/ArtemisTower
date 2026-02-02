# @artemis/core

Shared types, utilities, and schemas for ArtemisTower.

## Installation

```bash
bun add @artemis/core
```

## Features

- `Result<T, E>` type for error handling
- Normalized Message Format (NMF)
- LLMProvider types
- ToolDefinition schemas
- Configuration types
- Model registry (20+ models)
- Utility functions
- Circuit breaker pattern

## Usage

### Result Type

```typescript
import { Result, ok, err } from '@artemis/core';

function divide(a: number, b: number): Result<number, string> {
  if (b === 0) return err('Division by zero');
  return ok(a / b);
}
```

### Utilities

```typescript
import { generateId, sha256, retry, redactSecrets } from '@artemis/core';

const id = generateId(); // 'art_abc123...'
const hash = await sha256('data');
const result = await retry(() => fetchData(), 3);
```

### Circuit Breaker

```typescript
import { CircuitBreaker } from '@artemis/core';

const breaker = new CircuitBreaker({
  failureThreshold: 5,
  resetTimeout: 30000
});

const result = await breaker.execute(() => callExternalAPI());
```

### Model Registry

```typescript
import { getModel, listModels, getModelsByProvider } from '@artemis/core';

const model = getModel('gpt-4o');
const allModels = listModels();
const openaiModels = getModelsByProvider('openai');
```

## Exports

- Types: `NormalizedMessage`, `LLMProvider`, `ToolDefinition`, `ArtemisConfig`
- Utils: `generateId`, `sha256`, `retry`, `redactSecrets`
- Classes: `CircuitBreaker`
- Models: `getModel`, `listModels`, `selectModel`
