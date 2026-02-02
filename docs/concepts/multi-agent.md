---
title: Multi-Agent System
description: Parallel agent execution for complex tasks
---

# Multi-Agent System

ArtemisTower supports parallel execution with specialized agents.

## Agent Roles

### Main Agent

The orchestrator that coordinates all other agents.

- Receives user messages
- Delegates to specialized agents
- Synthesizes results
- Delivers final response

### Coder Agent

Specialized for code-related tasks.

- Code generation
- Code review
- Bug fixing
- Refactoring

### Researcher Agent

Focused on information gathering.

- Web search
- Document analysis
- Fact checking
- Summarization

## Architecture

```mermaid
graph TD
    User[User Message] --> Main[Main Agent]
    Main --> Dispatcher[Task Dispatcher]
    
    Dispatcher --> Pool[Agent Pool]
    Pool --> Coder[Coder Agent]
    Pool --> Researcher[Researcher Agent]
    Pool --> Custom[Custom Agents]
    
    Coder --> Coordinator[Coordinator]
    Researcher --> Coordinator
    Custom --> Coordinator
    
    Coordinator --> Main
    Main --> Response[Final Response]
```

## Components

### Task Dispatcher

Routes tasks to appropriate agents.

```typescript
interface TaskDispatcher {
  dispatch(task: AgentTask): Promise<AgentResult>;
  route(task: AgentTask): AgentRole;
}
```

### Agent Pool

Manages concurrent agent execution.

```typescript
interface AgentPool {
  maxConcurrency: number;
  execute(tasks: AgentTask[]): Promise<AgentResult[]>;
}
```

### Coordinator

Synthesizes results from multiple agents.

```typescript
interface Coordinator {
  coordinate(results: AgentResult[]): Promise<FinalResult>;
  resolveConflicts(results: AgentResult[]): AgentResult;
}
```

## Parallel Execution

For complex tasks, agents run in parallel:

```typescript
// Complex task decomposition
const tasks = [
  { type: 'research', query: 'Latest React patterns' },
  { type: 'code', request: 'Implement component' }
];

// Parallel execution
const results = await agentPool.execute(tasks);

// Synthesis
const response = await coordinator.coordinate(results);
```

## Configuration

```json
{
  "agent": {
    "multiAgent": {
      "enabled": true,
      "maxConcurrency": 3,
      "roles": ["main", "coder", "researcher"]
    }
  }
}
```

## Use Cases

### Code Review + Research

```
User: "Review this code and find best practices for error handling"

Main Agent:
├── Coder Agent: Reviews the code
└── Researcher Agent: Finds error handling best practices

Coordinator: Combines code review with best practices
```

### Complex Development

```
User: "Create a REST API with tests and documentation"

Main Agent:
├── Coder Agent 1: Implements API
├── Coder Agent 2: Writes tests
└── Researcher Agent: Gathers API design patterns

Coordinator: Assembles complete deliverable
```

## Benefits

- **Speed**: Parallel execution reduces wait time
- **Specialization**: Each agent optimized for its role
- **Quality**: Multiple perspectives on complex tasks
- **Scalability**: Add more agents as needed
