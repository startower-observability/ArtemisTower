# @artemis/sandbox

Deno-based sandbox for safe code execution.

## Installation

```bash
bun add @artemis/sandbox
```

## Features

- Deno isolate execution
- Permission controls
- Path whitelisting/blacklisting
- Execution timeouts
- Pool management

## Usage

### Single Execution

```typescript
import { SandboxExecutor, Presets } from '@artemis/sandbox';

const executor = new SandboxExecutor(Presets.RESTRICTED);

const result = await executor.execute(`
  console.log('Hello from sandbox');
  Deno.exit(0);
`);

console.log(result.stdout); // 'Hello from sandbox'
```

### Pool Management

```typescript
import { SandboxPool, Presets } from '@artemis/sandbox';

const pool = new SandboxPool({
  ...Presets.RESTRICTED,
  minSize: 2,
  maxSize: 10
});

// Concurrent execution
const results = await Promise.all([
  pool.execute(code1),
  pool.execute(code2),
  pool.execute(code3)
]);
```

## Permission Presets

### RESTRICTED (Default)

```typescript
{
  read: [],
  write: [],
  net: [],
  env: [],
  run: []
}
```

### TRUSTED

```typescript
{
  read: true,
  write: ['/tmp/artemis'],
  net: ['api.openai.com'],
  env: ['HOME'],
  run: ['ls', 'cat']
}
```

## Custom Permissions

```typescript
const config = {
  read: ['/path/to/read'],
  write: ['/path/to/write'],
  net: ['api.example.com'],
  timeout: 30000
};

const executor = new SandboxExecutor(config);
```

## Path Security

```typescript
{
  paths: {
    allowed: ['/home/user/projects'],
    denied: ['/home/user/.ssh', '/etc']
  }
}
```
