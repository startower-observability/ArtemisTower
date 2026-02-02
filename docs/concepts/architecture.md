---
title: Architecture
description: Understanding ArtemisTower's Citadel + Sentinel architecture
---

# Architecture

ArtemisTower uses a **Citadel + Sentinel** architecture designed for maximum security and isolation.

## Overview

```mermaid
graph TD
    User((User)) <-->|Messages| Bridge[Tier 1: Channel Bridges]
    
    subgraph "Host Machine / VPS"
        Bridge <-->|IPC / NMF| Bus[Tier 2: Message Bus]
        
        subgraph "Secure Core"
            Bus <--> Gateway[Security Gateway]
            Gateway <-->|Validated Request| Orch[Tier 3: Orchestrator]
            
            subgraph "Agent Runtime"
                Orch <-->|Plan & Execute| AgentPool[Agent Engine]
                AgentPool <-->|LLM API| LLM[External LLM Providers]
            end
            
            subgraph "Execution"
                AgentPool <-->|Tool Call| Sandbox[Tier 4: Deno Sandbox]
            end
            
            subgraph "Tier 5: Secure Foundation"
                Vault[(Vault)]
                EventStore[(Event Store)]
                Memory[(4-Layer Memory)]
            end
            
            Orch -.-> Vault
            Orch -.-> EventStore
            Orch -.-> Memory
        end
    end
```

## Design Principles

### Security by Design

- **Defense in Depth**: Multiple security layers, not single points
- **Zero Trust**: All internal requests verified
- **Least Privilege**: Each component has minimal permissions
- **Encryption Everywhere**: Data encrypted at rest and in transit

### Agentic by Nature

- **Plan-Execute-Evaluate**: Structured reasoning loop
- **Multi-Agent**: Parallel execution for complex tasks
- **Self-Correction**: Intelligent retry on failures
- **Tool Ecosystem**: Extensible capabilities

## The 5 Tiers

<Card title="Tier 1: Channel Bridges" href="/concepts/tiers#tier-1-channel-bridges">
  Stateless processes connecting to external platforms
</Card>

<Card title="Tier 2: Message Bus + Gateway" href="/concepts/tiers#tier-2-message-bus--gateway">
  Central communication and security checkpoint
</Card>

<Card title="Tier 3: Orchestrator" href="/concepts/tiers#tier-3-orchestrator">
  Session management and agent coordination
</Card>

<Card title="Tier 4: Sandbox" href="/concepts/tiers#tier-4-sandbox">
  Isolated tool execution environment
</Card>

<Card title="Tier 5: Secure Foundation" href="/concepts/tiers#tier-5-secure-foundation">
  Vault, Event Store, and Memory systems
</Card>

## Data Flow

1. **Message In**: User sends message via WhatsApp/Discord/Telegram
2. **Translation**: Bridge converts to Normalized Message Format (NMF)
3. **Security Check**: Gateway validates, scans for injection, strips PII
4. **Routing**: Orchestrator routes to appropriate session
5. **Processing**: Agent engine plans and executes
6. **Tool Use**: Sandbox executes any required tools
7. **Response**: Result flows back through the chain
8. **Audit**: Every step logged to Event Store

## Key Components

| Component | Responsibility |
|-----------|---------------|
| Bridge | Protocol translation only |
| Bus | Async IPC communication |
| Gateway | Security validation |
| Orchestrator | Session + routing |
| Agent | LLM reasoning + planning |
| Sandbox | Safe code execution |
| Vault | Secret storage |
| Memory | Context management |
| Event Store | Audit logging |
