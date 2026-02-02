---
title: Memory System
description: Understanding the 4-layer memory architecture
---

# Memory System

ArtemisTower uses a sophisticated 4-layer memory system for context management.

## Overview

```mermaid
graph LR
    Input[Input Message] --> RAM[Short-Term RAM]
    RAM -->|Flush/Summarize| SQL[Working Memory SQLite]
    SQL -->|Extract Facts| Graph[Long-Term Knowledge Graph]
    SQL -->|Vectorize| Vec[Vector Store]
    
    subgraph "Audit & Replay"
        Log[Episodic Event Log]
    end
    
    Input -.-> Log
```

## Layer 1: Short-Term Memory

**Storage**: RAM  
**Purpose**: Immediate conversation context

### Features

- Sliding window buffer (configurable size)
- Importance scoring per message
- Auto-eviction of low-importance items
- Fast access for current conversation

### Configuration

```json
{
  "memory": {
    "shortTerm": {
      "maxItems": 50,
      "evictionThreshold": 0.3
    }
  }
}
```

## Layer 2: Working Memory

**Storage**: SQLite (encrypted)  
**Purpose**: Session transcripts and summaries

### Features

- AES-256-GCM encryption
- Rolling summarization of old conversations
- Session isolation
- Searchable transcripts

### Summarization

When conversations grow long, working memory automatically:
1. Groups old messages
2. Generates summaries via LLM
3. Replaces verbose history with concise summaries
4. Maintains key facts and context

## Layer 3: Long-Term Memory

**Storage**: Vector Database + Knowledge Graph  
**Purpose**: Semantic knowledge and entity relationships

### Vector Store

- Semantic similarity search
- Multiple adapter support:
  - SQLite (local, default)
  - ChromaDB (production)
  - In-Memory (testing)

### Knowledge Graph

- Entity extraction from conversations
- Relationship mapping
- Fact storage with timestamps
- Contradiction detection

## Layer 4: Episodic Memory

**Storage**: Event Store (SQLite)  
**Purpose**: Full audit trail and replay

### Features

- Every message logged
- Cryptographic hash chain
- Tamper-evident design
- Time-travel debugging
- Context restoration

### Use Cases

- Audit and compliance
- Debug conversation issues
- Restore lost context
- Analyze patterns

## Memory Flow

1. **New Message** → Short-Term (RAM)
2. **Conversation Grows** → Working Memory (SQLite)
3. **Facts Extracted** → Long-Term (Vector + Graph)
4. **Every Step** → Episodic (Event Store)

## Querying Memory

The agent can query different layers:

```typescript
// Recent context
const recent = await memory.shortTerm.getRecent(10);

// Semantic search
const similar = await memory.longTerm.search("user preferences", 5);

// Specific session
const session = await memory.working.getSession(sessionId);

// Historical events
const events = await memory.episodic.getRange(startTime, endTime);
```
