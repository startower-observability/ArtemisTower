# @artemis/memory

4-layer memory system for context management.

## Installation

```bash
bun add @artemis/memory
```

## Features

- **Short-Term**: RAM with importance scoring
- **Working**: SQLite with encryption and summarization
- **Long-Term**: Vector + Knowledge Graph
- **Episodic**: Event-based history

## Usage

### Memory Service

```typescript
import { MemoryService } from '@artemis/memory';

const memory = new MemoryService(config);

// Store message
await memory.store({
  content: 'User asked about weather',
  importance: 0.8
});

// Recall relevant context
const context = await memory.recall('weather forecast', 5);

// Get session history
const history = await memory.getSessionHistory(sessionId);
```

### Short-Term Memory

```typescript
import { ShortTermMemory } from '@artemis/memory';

const stm = new ShortTermMemory({ maxItems: 50 });

stm.add({ content: 'Hello', importance: 0.5 });
const recent = stm.getRecent(10);
```

### Working Memory

```typescript
import { WorkingMemory } from '@artemis/memory';

const wm = new WorkingMemory(dbPath, encryptionKey);

await wm.saveTranscript(sessionId, messages);
const transcript = await wm.getTranscript(sessionId);

// Auto-summarization
await wm.summarizeOldMessages(sessionId);
```

### Long-Term Memory

```typescript
import { LongTermMemory, createVectorDatabase } from '@artemis/memory';

const vectorDb = createVectorDatabase({ type: 'sqlite', path: './vectors.db' });
const ltm = new LongTermMemory(vectorDb);

await ltm.store('Paris is the capital of France', embedding);
const results = await ltm.search(queryEmbedding, 5);
```

## Vector Database Adapters

- SQLite (local, default)
- ChromaDB (production)
- In-Memory (testing)
