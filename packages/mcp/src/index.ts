/**
 * @artemis/mcp
 *
 * Model Context Protocol (MCP) client and server implementation for ArtemisTower.
 * Enables connecting to external MCP servers and exposing Artemis tools to other apps.
 *
 * @see https://modelcontextprotocol.io/
 */

// Types
export {
  // JSON-RPC
  type JsonRpcRequest,
  type JsonRpcResponse,
  type JsonRpcNotification,
  type JsonRpcMessage,
  type JsonRpcError,
  type RequestId,
  JSONRPC_VERSION,
  MCP_PROTOCOL_VERSION,
  ErrorCode,
  // MCP Protocol
  type ServerCapabilities,
  type ClientCapabilities,
  type Implementation,
  type MCPTool,
  type MCPResource,
  type MCPPrompt,
  type ToolInputSchema,
  type ToolCallResult,
  type TextContent,
  type ImageContent,
  type ResourceContent,
  type ToolResultContent,
  // Method types
  type InitializeParams,
  type InitializeResult,
  type ListToolsResult,
  type ListResourcesResult,
  type ListPromptsResult,
  type CallToolResult,
  type ReadResourceResult,
  type GetPromptResult,
  MCPMethod,
  // Schemas
  JsonRpcRequestSchema,
  JsonRpcResponseSchema,
  JsonRpcNotificationSchema,
  MCPToolSchema,
  MCPResourceSchema,
  MCPPromptSchema,
  // Helpers
  createRequest,
  createNotification,
  createSuccessResponse,
  createErrorResponse,
  isErrorResponse,
  isNotification,
  isRequest,
  isResponse,
} from "./types.js";

// Transport
export {
  type MCPTransport,
  type TransportState,
  type TransportEvents,
  type StdioTransportConfig,
  type HttpTransportConfig,
  type PendingRequest,
  createStdioTransport,
  createHttpTransport,
  createRequestManager,
  recommendTransport,
  isBrowser,
} from "./transport.js";

// Client
export {
  type MCPClientConfig,
  type MCPClientState,
  type MCPClientEvents,
  type MCPClient,
  type MCPServerConfig,
  type MCPManager,
  type MCPToolDefinition,
  createMCPClient,
  createMCPManager,
} from "./client.js";

// Integration
export {
  type ToolResult,
  type AutoRegisterOptions,
  mcpResultToToolResult,
  createMCPToolHandler,
  createMCPManagerToolHandler,
  registerMCPTools,
  registerMCPManagerTools,
  setupAutoRegister,
} from "./integration.js";

// Server
export {
  type ServerTool,
  type ServerResource,
  type ServerPrompt,
  type ServerToolHandler,
  type ServerResourceHandler,
  type ServerPromptHandler,
  type MCPServerConfig as MCPServerOptions,
  type MCPServerEvents,
  type MCPServer,
  type HttpServerOptions,
  type HttpServerResult,
  type ArtemisToolDefinition,
  type ArtemisToolHandler,
  createMCPServer,
  runStdioServer,
  runHttpServer,
  registerArtemisTools,
} from "./server.js";
