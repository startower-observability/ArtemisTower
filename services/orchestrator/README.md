# Orchestrator Service

Session management and agent coordination for ArtemisTower.

## Features

- Session management with isolation
- Message routing with priority queue
- Memory integration
- Response delivery via bus
- HTTP server with IPC bus hosting

## Usage

### Start Orchestrator

```bash
bun run orchestrator
```

### HTTP Endpoints

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/health` | GET | Health check |
| `/ready` | GET | Readiness check |
| `/message` | POST | Process message |
| `/sessions` | GET | List sessions |
| `/sessions/:id` | GET | Get session |

### Configuration

```json
{
  "orchestrator": {
    "port": 3001,
    "sessionTimeout": 3600000,
    "maxConcurrentSessions": 100
  }
}
```

## Session Management

Each user session is isolated:

```typescript
const session = await sessionManager.getOrCreate(userId);
await session.process(message);
```

## Message Routing

Priority-based message queue:

```typescript
const router = new MessageRouter({
  priorities: ['high', 'normal', 'low']
});

await router.route(message);
```

## Bus Integration

Orchestrator hosts the IPC bus:

```typescript
const orchestrator = new Orchestrator({
  busPath: '/tmp/artemis-bus.sock'
});

await orchestrator.start();
```
