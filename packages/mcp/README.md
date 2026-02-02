# @artemis/mcp

Model Context Protocol (MCP) client and server implementation.

## Installation

```bash
bun add @artemis/mcp
```

## Features

- MCP Client (connect to external servers)
- MCP Server (expose tools to other apps)
- Stdio and HTTP transports
- Tool registry integration

## Usage

### MCP Client

```typescript
import { MCPClient } from '@artemis/mcp';

const client = new MCPClient({
  command: 'npx',
  args: ['@modelcontextprotocol/server-filesystem', '/path']
});

await client.connect();

// List available tools
const tools = await client.listTools();

// Call a tool
const result = await client.callTool('read_file', { path: '/file.txt' });

await client.disconnect();
```

### MCP Manager

```typescript
import { MCPManager } from '@artemis/mcp';

const manager = new MCPManager();

// Connect to multiple servers
await manager.connect('filesystem', {
  command: 'npx',
  args: ['@mcp/server-filesystem', '/path']
});

await manager.connect('github', {
  command: 'npx',
  args: ['@mcp/server-github']
});

// Get all tools from all servers
const allTools = await manager.listAllTools();
```

### MCP Server

```typescript
import { MCPServer } from '@artemis/mcp';

const server = new MCPServer({
  name: 'artemis',
  version: '1.0.0',
  tools: toolRegistry.getAll()
});

// Start server on stdio
await server.start('stdio');

// Or HTTP
await server.start('http', { port: 3003 });
```

## Tool Registry Integration

```typescript
import { integrateWithToolRegistry } from '@artemis/mcp';

// Add MCP tools to registry
await integrateWithToolRegistry(mcpManager, toolRegistry);
```
