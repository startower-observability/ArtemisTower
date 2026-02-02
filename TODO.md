# ArtemisTower - TODO List

**Last Updated:** 2026-02-01 (Session 7)  
**Status:** In Development

---

## Overview

Berdasarkan PRD dan analisis codebase, berikut adalah daftar lengkap fitur yang sudah dan belum diimplementasi.

---

## Legend

- [x] Implemented
- [ ] Not Implemented
- [~] Partially Implemented / Has TODOs

---

## 1. Core Packages

### packages/core
- [x] Result<T,E> type for error handling
- [x] Normalized Message Format (NMF)
- [x] LLMProvider types (openai, anthropic, google, antigravity)
- [x] ToolDefinition and ToolResult types
- [x] Configuration types (ArtemisConfig, AgentConfig, etc.)
- [x] Zod validation schemas
- [x] Model registry (20+ models, 4 providers)
- [x] Model selector with filtering and suggestions
- [x] Utility functions (generateId, sha256, retry, redactSecrets)
- [x] **Circuit Breaker** - resilient API call pattern

### packages/vault
- [x] AES-256-GCM encryption
- [x] PBKDF2 key derivation
- [x] Keytar OS keychain integration
- [x] Encrypted file fallback
- [x] Hybrid VaultService

### packages/bus
- [x] Unix socket IPC server/client
- [x] Message types (message, command, response, event, heartbeat, error)
- [x] Auto-reconnect client
- [x] Request/response with timeout
- [x] Broadcast support

### packages/auth
- [x] AuthProfile types (API key and OAuth)
- [x] AuthService with profile management
- [x] Token refresh for OAuth
- [x] Antigravity OAuth with PKCE
- [x] Manual flow for remote/SSH environments

### packages/memory
- [x] Short-Term Memory (RAM with importance scoring)
- [x] Working Memory (SQLite session transcripts)
- [x] Long-Term Memory (Vector + Knowledge Graph)
- [x] Episodic Memory (Event Store based)
- [x] MemoryService unified interface
- [x] **Working memory encryption - Uses AES-256-GCM**
- [x] **Rolling Summarization** - Auto-summarize old conversations (NEW Session 4)

### packages/event-store
- [x] SQLite-based event store
- [x] Hash chain for tamper detection
- [x] Event categorization
- [x] Query methods (getById, getByType, getRange, etc.)
- [x] Chain verification

### packages/sandbox
- [x] Deno subprocess executor
- [x] Permission controls (read/write/net/env/run)
- [x] Path whitelisting/blacklisting
- [x] Sandbox pool with concurrency
- [x] Preset configs (RESTRICTED, TRUSTED)

### packages/media
- [x] OpenAI Whisper STT
- [x] Deepgram STT
- [x] **Google Cloud STT** - Full implementation (NEW Session 4)
- [x] OpenAI TTS
- [x] ElevenLabs TTS
- [x] **Google Cloud TTS** - Full implementation with Neural2/WaveNet voices (NEW Session 4)
- [x] Unified MediaService interface

---

## 2. Services

### services/gateway
- [x] Token bucket rate limiting
- [x] Content scanner (20+ prompt injection patterns)
- [x] Heuristic checks
- [x] Request validation with Zod
- [x] Security policies
- [x] Gateway stats
- [x] **PII Stripper** - detects and redacts 15+ PII types
- [x] **startGateway()** - Full HTTP server with /health, /ready, /stats, /scan endpoints (NEW Session 4)

### services/orchestrator
- [x] SessionManager with isolation
- [x] MessageRouter with priority queue
- [x] Orchestrator integrating gateway, memory, agent
- [x] Session timeouts
- [x] **sendResponse() - Sends via bus to bridges**
- [x] **startOrchestrator()** - Full HTTP server with IPC bus hosting (NEW Session 4)

### services/agent
- [x] Agent engine with Execute loop
- [x] LLM provider integration (Vercel AI SDK)
- [x] Streaming and non-streaming generation
- [x] Tool registry with versioning
- [x] Built-in tools (read_file, write_file, list_directory, shell, think)
- [x] Voice tools (transcribe_audio, synthesize_speech, list_voices)
- [x] **Browser tools** - browser_fetch for web scraping (NEW Session 4)
- [x] Self-correction on tool failures
- [x] **web_search tool - Supports Tavily, Brave, SerpAPI**
- [x] **Planner** - Plan-Execute-Evaluate loop
- [x] **Action Approval System** - Risk assessment and approval workflow
- [x] **Circuit Breaker for LLM calls** - Resilient provider with auto-recovery
- [x] **startAgentRuntime()** - Full HTTP server with /health, /ready, /stats, /run, /tools endpoints (NEW Session 4)

---

## 3. Bridges

### bridges/whatsapp
- [x] Baileys integration
- [x] Message normalization to NMF
- [x] Bus integration
- [x] Session persistence
- [x] QR code display

### bridges/discord
- [x] discord.js integration
- [x] Message handling (text, images, files, stickers)
- [x] Reply threading, mentions
- [x] DM and guild support
- [x] Message splitting

### bridges/telegram
- [x] grammY integration
- [x] Message handling (all types)
- [x] Inline/reply keyboards
- [x] Private and group chat
- [x] Long polling

---

## 4. CLI

### cli/src/commands
- [x] init - Project initialization
- [x] start - Start services
- [x] stop - Stop services
- [x] status - Show status
- [x] chat - Interactive chat with /model switching
- [x] models - Model listing, picking, info, suggestions
- [x] auth - **IMPLEMENTED**
  - [x] auth login (API key + Antigravity OAuth)
  - [x] auth logout
  - [x] auth list
  - [x] auth status
  - [x] auth set-default
- [x] config - **IMPLEMENTED**
  - [x] config get (dot notation)
  - [x] config set
  - [x] config show
  - [x] config reset
  - [x] config path
  - [x] config edit
- [x] logs - **IMPLEMENTED**
  - [x] logs show (with filters)
  - [x] logs tail (real-time)
  - [x] logs list
  - [x] logs clear
  - [x] logs path
- [x] whatsapp - Bridge management
- [x] discord - Bridge management
- [x] telegram - Bridge management

---

## 5. DevOps

### Docker
- [x] **Dockerfile** - Multi-stage build with targets for each service
- [x] **docker-compose.yml** - Full stack with Redis, optional Postgres
- [x] **.env.example** - Environment configuration template
- [x] **.dockerignore** - Optimized build context

---

## 6. Missing from PRD (Not Implemented)

### Agent Capabilities
- [x] **Planning Phase** - Plan-Execute-Evaluate **DONE**
- [x] **Evaluator Phase** - Integrated into coordinator with result synthesis **DONE Session 6**
- [x] **Multi-Agent Parallelism** - Main/Coder/Researcher agents with parallel execution **DONE Session 6**
- [x] **Browser Tool** - ~~Mentioned in PRD 4.3 but not implemented~~ **DONE Session 4**

### Security & Privacy
- [ ] **ML-based Content Scanning** - Only regex patterns, PRD mentions ML-based
- [x] **PII Stripping** - **DONE**
- [ ] **Secret Redaction** - redactSecrets() exists but not integrated into pipeline
- [x] **Action Approval System** - **DONE**
- [ ] **Data Minimization** - Token references for secrets not implemented

### Extensibility
- [x] **MCP Client** - Model Context Protocol client for external tools **DONE Session 5**
- [x] **MCP Server** - Act as MCP server for other apps **DONE Session 5**
- [x] **Skills System** - JSON Schema-validated, hot-reloadable skills **DONE Session 5**

### Resilience
- [x] **Circuit Breakers** - **DONE**
- [ ] **Process Supervision** - Auto-restart crashed bridges/sandbox
- [ ] **Graceful Degradation** - Continue with reduced capability if components fail

### Testing
- [x] **Unit Tests** - 285 tests across core, gateway, agent, memory packages
- [ ] **Integration Tests** - No E2E tests

### Memory Enhancements
- [x] **Rolling Summarization** - ~~Auto-summarize old conversations~~ **DONE Session 4**
- [x] **Vector Database Integration** - SQLite, ChromaDB, Memory adapters with factory **DONE Session 7**

---

## 7. Priority Tasks

### HIGH Priority (All Completed ✅)
1. [x] Implement `auth` CLI commands (login, logout, list) - **DONE Session 2**
2. [x] Implement `config` CLI commands (get, set, show) - **DONE Session 2**
3. [x] Implement `logs` CLI command - **DONE Session 2**
4. [x] Integrate web_search tool with actual API (Brave/Tavily/SerpAPI) - **DONE Session 2**
5. [x] Connect orchestrator sendResponse() to bus → bridges - **DONE Session 2**
6. [x] Fix working memory encryption (use proper AES-256-GCM) - **DONE Session 2**

### MEDIUM Priority (All Completed ✅)
7. [x] Implement Planning phase in agent - **DONE Session 2**
8. [x] Implement Action Approval system for critical operations - **DONE Session 2**
9. [x] Add PII stripping to gateway pipeline - **DONE Session 3**
10. [x] Implement Circuit Breakers for external APIs - **DONE Session 3**
11. [x] Create Dockerfile and docker-compose.yml - **DONE Session 3**
12. [x] Add unit tests for core packages - **DONE Session 3** (141 tests)

### LOW Priority (Partially Completed)
13. [x] Add Google Cloud STT/TTS support - **DONE Session 4**
14. [x] Implement MCP client/server - **DONE Session 5**
15. [x] Implement Skills system - **DONE Session 5**
16. [x] Add Browser tool - **DONE Session 4**
17. [x] Implement Multi-Agent parallelism - **DONE Session 6**
18. [ ] Add ML-based content scanning (e.g., with embeddings)
19. [x] Implement Rolling Summarization - **DONE Session 4**
20. [x] Integrate proper vector database (SQLite/ChromaDB/Memory) - **DONE Session 7**

---

## 8. Technical Debt

| File | Line | Issue |
|------|------|-------|
| ~~`services/gateway/src/index.ts`~~ | ~~56~~ | ~~startGateway() is placeholder~~ **FIXED Session 4** |
| ~~`services/agent/src/index.ts`~~ | ~~59~~ | ~~startAgentRuntime() is placeholder~~ **FIXED Session 4** |
| ~~`packages/media/src/stt/index.ts`~~ | ~~44~~ | ~~Google Cloud STT TODO~~ **FIXED Session 4** |
| ~~`packages/media/src/tts/index.ts`~~ | ~~51~~ | ~~Google Cloud TTS TODO~~ **FIXED Session 4** |

---

## 9. New Files Created (Sessions 2-5)

| File | Description |
|------|-------------|
| `cli/src/commands/logs.ts` | Logs CLI command (show, tail, list, clear, path) |
| `services/agent/src/planner.ts` | Plan-Execute-Evaluate loop |
| `services/agent/src/approval.ts` | Action approval with risk assessment |
| `services/gateway/src/pii-stripper.ts` | PII detection and redaction |
| `packages/core/src/utils/circuit-breaker.ts` | Circuit breaker pattern implementation |
| `Dockerfile` | Multi-stage Docker build |
| `docker-compose.yml` | Full stack orchestration |
| `.env.example` | Environment configuration template |
| `.dockerignore` | Docker build context exclusions |
| `packages/media/src/stt/google.ts` | Google Cloud Speech-to-Text provider (NEW Session 4) |
| `packages/media/src/tts/google.ts` | Google Cloud Text-to-Speech provider (NEW Session 4) |
| `services/agent/src/tools/browser.ts` | Browser fetch/scraping tools (NEW Session 4) |
| `packages/memory/src/summarization.ts` | Rolling summarization module (NEW Session 4) |
| `packages/mcp/src/types.ts` | MCP protocol types (JSON-RPC, tools, resources) (NEW Session 5) |
| `packages/mcp/src/transport.ts` | MCP transports (stdio, HTTP) (NEW Session 5) |
| `packages/mcp/src/client.ts` | MCP Client and Manager (NEW Session 5) |
| `packages/mcp/src/integration.ts` | ToolRegistry integration helpers (NEW Session 5) |
| `packages/mcp/src/server.ts` | MCP Server implementation (NEW Session 5) |
| `packages/mcp/src/index.ts` | MCP package exports (NEW Session 5) |
| `packages/skills/src/types.ts` | Skill types and validation schemas (NEW Session 5) |
| `packages/skills/src/loader.ts` | File-based skill loading with hot-reload (NEW Session 5) |
| `packages/skills/src/registry.ts` | Skill registry and prompt building (NEW Session 5) |
| `packages/skills/src/builtin.ts` | 7 built-in skills (coding, debug, research, etc.) (NEW Session 5) |
| `packages/skills/src/index.ts` | Skills package exports (NEW Session 5) |
| `services/agent/src/multi-agent/types.ts` | Multi-agent types and schemas (NEW Session 6) |
| `services/agent/src/multi-agent/roles.ts` | Agent roles (Main, Coder, Researcher, etc.) (NEW Session 6) |
| `services/agent/src/multi-agent/pool.ts` | Agent pool for parallel execution (NEW Session 6) |
| `services/agent/src/multi-agent/dispatcher.ts` | Task dispatcher and routing (NEW Session 6) |
| `services/agent/src/multi-agent/coordinator.ts` | Agent coordinator for orchestration (NEW Session 6) |
| `services/agent/src/multi-agent/index.ts` | Multi-agent module exports (NEW Session 6) |
| `packages/memory/src/vector/types.ts` | Vector database types and interfaces (NEW Session 7) |
| `packages/memory/src/vector/sqlite.ts` | SQLite-based local vector database (NEW Session 7) |
| `packages/memory/src/vector/chromadb.ts` | ChromaDB adapter for production (NEW Session 7) |
| `packages/memory/src/vector/memory.ts` | In-memory vector database for testing (NEW Session 7) |
| `packages/memory/src/vector/factory.ts` | Vector database factory function (NEW Session 7) |
| `packages/memory/src/vector/index.ts` | Vector module exports (NEW Session 7) |
| `packages/memory/tests/vector.test.ts` | 51 tests for vector database (NEW Session 7) |

---

## 10. Dependencies to Add

```bash
# For Vector DB
bun add chromadb

# For ML-based scanning
bun add @xenova/transformers

# For Browser automation (optional - for full browser_screenshot)
bun add puppeteer

# For Integration Testing
bun add -d vitest @testing-library/react
```

---

## Notes

- Model Selector CLI: **COMPLETED**
- Voice Support (STT/TTS): **COMPLETED** (OpenAI + Deepgram + ElevenLabs + Google Cloud)
- All three bridges (WhatsApp, Discord, Telegram): **COMPLETED**
- 4-Layer Memory System: **COMPLETED** (encryption + rolling summarization)
- Core security (Vault, Event Store): **COMPLETED**
- PII Stripping: **COMPLETED** (15+ PII types with configurable redaction)
- Circuit Breakers: **COMPLETED** (with state transitions and callbacks)
- Docker Setup: **COMPLETED** (multi-service with profiles)
- Service Entry Points: **COMPLETED** (all 3 services have HTTP servers with health checks)
- Browser Tool: **COMPLETED** (fetch/parse HTML, lightweight scraping)
- Rolling Summarization: **COMPLETED** (extractive + LLM-based options)
- Multi-Agent System: **COMPLETED** (roles, pool, dispatcher, coordinator) (NEW Session 6)
- Vector Database: **COMPLETED** (SQLite, ChromaDB, Memory adapters with factory) (NEW Session 7)
