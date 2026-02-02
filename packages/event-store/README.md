# @artemis/event-store

Immutable, tamper-evident event logging.

## Installation

```bash
bun add @artemis/event-store
```

## Features

- SQLite-based storage
- Cryptographic hash chain
- Event categorization
- Tamper detection
- Query methods

## Usage

### Basic Usage

```typescript
import { EventStore } from '@artemis/event-store';

const store = new EventStore('./events.db');

// Append event
const event = await store.append({
  type: 'message',
  category: 'chat',
  data: { content: 'Hello' }
});

// Get by ID
const retrieved = await store.getById(event.id);
```

### Querying

```typescript
// By type
const messages = await store.getByType('message');

// By time range
const recent = await store.getRange(
  Date.now() - 3600000, // 1 hour ago
  Date.now()
);

// By category
const chatEvents = await store.getByCategory('chat');
```

### Tamper Detection

```typescript
// Verify chain integrity
const { valid, errors } = await store.verifyChain();

if (!valid) {
  console.error('Chain tampered:', errors);
}
```

## Event Structure

```typescript
interface Event {
  id: string;
  type: string;
  category: string;
  timestamp: number;
  data: unknown;
  previousHash: string;
  hash: string;
}
```

## Hash Chain

Each event's hash includes the previous event's hash, creating an immutable chain:

```
Event 1: hash = SHA256(data + "0")
Event 2: hash = SHA256(data + Event1.hash)
Event 3: hash = SHA256(data + Event2.hash)
```
