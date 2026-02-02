# Agent Service

LLM-powered agent engine for ArtemisTower.

## Features

- Plan-Execute-Evaluate loop
- Multi-agent parallelism
- Tool registry with versioning
- Built-in tools
- Self-correction
- Circuit breaker for resilience

## Usage

### Start Agent Runtime

```bash
bun run agent
```

### HTTP Endpoints

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/health` | GET | Health check |
| `/ready` | GET | Readiness check |
| `/stats` | GET | Agent statistics |
| `/run` | POST | Run agent |
| `/tools` | GET | List tools |

## Agent Loop

Plan-Execute-Evaluate:

```typescript
const agent = new AgentEngine(config);

const response = await agent.run({
  messages: conversation,
  tools: availableTools
});
```

## Multi-Agent

Parallel execution with specialized agents:

```typescript
const coordinator = new AgentCoordinator({
  roles: ['main', 'coder', 'researcher']
});

const result = await coordinator.execute(task);
```

## Built-in Tools

| Tool | Description |
|------|-------------|
| read_file | Read file contents |
| write_file | Write file contents |
| list_directory | List directory |
| shell | Execute commands |
| web_search | Search the web |
| browser_fetch | Fetch web pages |
| think | Internal reasoning |

## Voice Tools

| Tool | Description |
|------|-------------|
| transcribe_audio | STT |
| synthesize_speech | TTS |
| list_voices | Available voices |

## LLM Providers

Via Vercel AI SDK:

- OpenAI
- Anthropic
- Google
- Antigravity
