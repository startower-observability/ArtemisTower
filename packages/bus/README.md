# @artemis/bus

Asynchronous IPC message bus for inter-process communication.

## Installation

```bash
bun add @artemis/bus
```

## Features

- Unix Socket (Linux/macOS) and Named Pipe (Windows) support
- Message types: message, command, response, event, heartbeat, error
- Auto-reconnect client
- Request/response with timeout
- Broadcast support

## Usage

### Server

```typescript
import { BusServer } from '@artemis/bus';

const server = new BusServer('/tmp/artemis-bus.sock');

server.on('message', (msg, client) => {
  console.log('Received:', msg);
  client.send({ type: 'response', data: 'OK' });
});

await server.start();
```

### Client

```typescript
import { BusClient } from '@artemis/bus';

const client = new BusClient('/tmp/artemis-bus.sock');

await client.connect();

// Send message
client.send({ type: 'message', content: 'Hello' });

// Request/response
const response = await client.request({ type: 'command', action: 'status' });

// Listen for events
client.on('event', (event) => {
  console.log('Event:', event);
});
```

## Message Types

```typescript
type BusMessage = {
  type: 'message' | 'command' | 'response' | 'event' | 'heartbeat' | 'error';
  id?: string;
  data?: unknown;
};
```

## Auto-Reconnect

```typescript
const client = new BusClient(path, {
  reconnect: true,
  reconnectInterval: 1000,
  maxReconnectAttempts: 10
});
```
