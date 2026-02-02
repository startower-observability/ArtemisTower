/**
 * MCP Protocol Types
 *
 * Model Context Protocol (MCP) is an open standard for connecting AI models
 * to external data sources and tools. This module defines all the protocol
 * types based on the MCP specification.
 *
 * @see https://spec.modelcontextprotocol.io/
 */

import { z } from "zod";

// ============================================================================
// JSON-RPC 2.0 Base Types
// ============================================================================

export const JSONRPC_VERSION = "2.0" as const;
export const MCP_PROTOCOL_VERSION = "2024-11-05" as const;

/** JSON-RPC request ID */
export type RequestId = string | number;

/** JSON-RPC error codes */
export const ErrorCode = {
  ParseError: -32700,
  InvalidRequest: -32600,
  MethodNotFound: -32601,
  InvalidParams: -32602,
  InternalError: -32603,
  // MCP-specific error codes
  ServerNotInitialized: -32002,
  UnknownErrorCode: -32001,
} as const;

export type ErrorCode = (typeof ErrorCode)[keyof typeof ErrorCode];

/** JSON-RPC Error */
export interface JsonRpcError {
  code: number;
  message: string;
  data?: unknown;
}

/** JSON-RPC Request */
export interface JsonRpcRequest<T = unknown> {
  jsonrpc: typeof JSONRPC_VERSION;
  id: RequestId;
  method: string;
  params?: T | undefined;
}

/** JSON-RPC Response (success) */
export interface JsonRpcSuccessResponse<T = unknown> {
  jsonrpc: typeof JSONRPC_VERSION;
  id: RequestId;
  result: T;
}

/** JSON-RPC Response (error) */
export interface JsonRpcErrorResponse {
  jsonrpc: typeof JSONRPC_VERSION;
  id: RequestId | null;
  error: JsonRpcError;
}

/** JSON-RPC Response */
export type JsonRpcResponse<T = unknown> = JsonRpcSuccessResponse<T> | JsonRpcErrorResponse;

/** JSON-RPC Notification (no response expected) */
export interface JsonRpcNotification<T = unknown> {
  jsonrpc: typeof JSONRPC_VERSION;
  method: string;
  params?: T | undefined;
}

/** Any JSON-RPC message */
export type JsonRpcMessage = JsonRpcRequest | JsonRpcResponse | JsonRpcNotification;

// ============================================================================
// MCP Capability Types
// ============================================================================

/** Server capabilities advertised during initialization */
export interface ServerCapabilities {
  /** Experimental features */
  experimental?: Record<string, unknown>;
  /** Logging support */
  logging?: Record<string, never>;
  /** Prompt template support */
  prompts?: {
    listChanged?: boolean;
  };
  /** Resource support */
  resources?: {
    subscribe?: boolean;
    listChanged?: boolean;
  };
  /** Tool support */
  tools?: {
    listChanged?: boolean;
  };
}

/** Client capabilities sent during initialization */
export interface ClientCapabilities {
  /** Experimental features */
  experimental?: Record<string, unknown>;
  /** Roots (workspace directories) support */
  roots?: {
    listChanged?: boolean;
  };
  /** Sampling (LLM inference) support */
  sampling?: Record<string, never>;
}

/** Implementation info */
export interface Implementation {
  name: string;
  version: string;
}

// ============================================================================
// MCP Tool Types
// ============================================================================

/** JSON Schema for tool parameters */
export interface ToolInputSchema {
  type: "object";
  properties?: Record<string, unknown>;
  required?: string[];
  additionalProperties?: boolean;
}

/** Tool definition from an MCP server */
export interface MCPTool {
  /** Unique tool name */
  name: string;
  /** Human-readable description */
  description?: string;
  /** JSON Schema for input parameters */
  inputSchema: ToolInputSchema;
}

/** Tool call request */
export interface ToolCallRequest {
  name: string;
  arguments?: Record<string, unknown>;
}

/** Content types for tool results */
export interface TextContent {
  type: "text";
  text: string;
}

export interface ImageContent {
  type: "image";
  data: string; // base64 encoded
  mimeType: string;
}

export interface ResourceContent {
  type: "resource";
  resource: {
    uri: string;
    mimeType?: string;
    text?: string;
    blob?: string; // base64 encoded
  };
}

export type ToolResultContent = TextContent | ImageContent | ResourceContent;

/** Tool call result */
export interface ToolCallResult {
  content: ToolResultContent[];
  isError?: boolean;
}

// ============================================================================
// MCP Resource Types
// ============================================================================

/** Resource definition */
export interface MCPResource {
  /** Unique resource URI */
  uri: string;
  /** Human-readable name */
  name: string;
  /** Description */
  description?: string;
  /** MIME type */
  mimeType?: string;
}

/** Resource template for dynamic resources */
export interface ResourceTemplate {
  /** URI template with placeholders */
  uriTemplate: string;
  /** Human-readable name */
  name: string;
  /** Description */
  description?: string;
  /** MIME type */
  mimeType?: string;
}

/** Resource contents */
export interface ResourceContents {
  uri: string;
  mimeType?: string;
  text?: string;
  blob?: string; // base64 encoded
}

// ============================================================================
// MCP Prompt Types
// ============================================================================

/** Prompt argument definition */
export interface PromptArgument {
  /** Argument name */
  name: string;
  /** Description */
  description?: string;
  /** Whether this argument is required */
  required?: boolean;
}

/** Prompt definition */
export interface MCPPrompt {
  /** Unique prompt name */
  name: string;
  /** Human-readable description */
  description?: string;
  /** Arguments for the prompt template */
  arguments?: PromptArgument[];
}

/** Prompt message role */
export type PromptRole = "user" | "assistant";

/** Prompt message content */
export interface PromptMessage {
  role: PromptRole;
  content: TextContent | ImageContent | ResourceContent;
}

/** Get prompt result */
export interface GetPromptResult {
  description?: string;
  messages: PromptMessage[];
}

// ============================================================================
// MCP Method Types
// ============================================================================

// --- Initialization ---

export interface InitializeParams {
  protocolVersion: string;
  capabilities: ClientCapabilities;
  clientInfo: Implementation;
}

export interface InitializeResult {
  protocolVersion: string;
  capabilities: ServerCapabilities;
  serverInfo: Implementation;
  instructions?: string;
}

// --- Tools ---

export interface ListToolsParams {
  cursor?: string;
}

export interface ListToolsResult {
  tools: MCPTool[];
  nextCursor?: string;
}

export interface CallToolParams {
  name: string;
  arguments?: Record<string, unknown>;
}

export type CallToolResult = ToolCallResult;

// --- Resources ---

export interface ListResourcesParams {
  cursor?: string;
}

export interface ListResourcesResult {
  resources: MCPResource[];
  nextCursor?: string;
}

export interface ListResourceTemplatesParams {
  cursor?: string;
}

export interface ListResourceTemplatesResult {
  resourceTemplates: ResourceTemplate[];
  nextCursor?: string;
}

export interface ReadResourceParams {
  uri: string;
}

export interface ReadResourceResult {
  contents: ResourceContents[];
}

export interface SubscribeResourceParams {
  uri: string;
}

export interface UnsubscribeResourceParams {
  uri: string;
}

// --- Prompts ---

export interface ListPromptsParams {
  cursor?: string;
}

export interface ListPromptsResult {
  prompts: MCPPrompt[];
  nextCursor?: string;
}

export interface GetPromptParams {
  name: string;
  arguments?: Record<string, string>;
}

// --- Logging ---

export type LogLevel =
  | "debug"
  | "info"
  | "notice"
  | "warning"
  | "error"
  | "critical"
  | "alert"
  | "emergency";

export interface LoggingMessageParams {
  level: LogLevel;
  logger?: string;
  data: unknown;
}

// --- Roots ---

export interface Root {
  uri: string;
  name?: string;
}

export interface ListRootsResult {
  roots: Root[];
}

// --- Sampling ---

export interface SamplingMessage {
  role: "user" | "assistant";
  content: TextContent | ImageContent;
}

export interface ModelHint {
  name?: string;
}

export interface ModelPreferences {
  hints?: ModelHint[];
  costPriority?: number;
  speedPriority?: number;
  intelligencePriority?: number;
}

export interface CreateMessageParams {
  messages: SamplingMessage[];
  modelPreferences?: ModelPreferences;
  systemPrompt?: string;
  includeContext?: "none" | "thisServer" | "allServers";
  temperature?: number;
  maxTokens: number;
  stopSequences?: string[];
  metadata?: Record<string, unknown>;
}

export interface CreateMessageResult {
  role: "assistant";
  content: TextContent | ImageContent;
  model: string;
  stopReason?: "endTurn" | "stopSequence" | "maxTokens";
}

// ============================================================================
// MCP Method Names
// ============================================================================

export const MCPMethod = {
  // Lifecycle
  Initialize: "initialize",
  Initialized: "notifications/initialized",
  Ping: "ping",

  // Tools
  ListTools: "tools/list",
  CallTool: "tools/call",
  ToolsListChanged: "notifications/tools/list_changed",

  // Resources
  ListResources: "resources/list",
  ListResourceTemplates: "resources/templates/list",
  ReadResource: "resources/read",
  Subscribe: "resources/subscribe",
  Unsubscribe: "resources/unsubscribe",
  ResourceUpdated: "notifications/resources/updated",
  ResourceListChanged: "notifications/resources/list_changed",

  // Prompts
  ListPrompts: "prompts/list",
  GetPrompt: "prompts/get",
  PromptsListChanged: "notifications/prompts/list_changed",

  // Logging
  SetLoggingLevel: "logging/setLevel",
  LogMessage: "notifications/message",

  // Roots (client -> server)
  ListRoots: "roots/list",
  RootsListChanged: "notifications/roots/list_changed",

  // Sampling (server -> client)
  CreateMessage: "sampling/createMessage",

  // Cancellation
  CancelRequest: "notifications/cancelled",

  // Progress
  Progress: "notifications/progress",
} as const;

export type MCPMethod = (typeof MCPMethod)[keyof typeof MCPMethod];

// ============================================================================
// Zod Schemas for Validation
// ============================================================================

export const JsonRpcRequestSchema = z.object({
  jsonrpc: z.literal("2.0"),
  id: z.union([z.string(), z.number()]),
  method: z.string(),
  params: z.unknown().optional(),
});

export const JsonRpcResponseSchema = z.union([
  z.object({
    jsonrpc: z.literal("2.0"),
    id: z.union([z.string(), z.number()]),
    result: z.unknown(),
  }),
  z.object({
    jsonrpc: z.literal("2.0"),
    id: z.union([z.string(), z.number(), z.null()]),
    error: z.object({
      code: z.number(),
      message: z.string(),
      data: z.unknown().optional(),
    }),
  }),
]);

export const JsonRpcNotificationSchema = z.object({
  jsonrpc: z.literal("2.0"),
  method: z.string(),
  params: z.unknown().optional(),
});

export const MCPToolSchema = z.object({
  name: z.string(),
  description: z.string().optional(),
  inputSchema: z.object({
    type: z.literal("object"),
    properties: z.record(z.string(), z.unknown()).optional(),
    required: z.array(z.string()).optional(),
    additionalProperties: z.boolean().optional(),
  }),
});

export const MCPResourceSchema = z.object({
  uri: z.string(),
  name: z.string(),
  description: z.string().optional(),
  mimeType: z.string().optional(),
});

export const MCPPromptSchema = z.object({
  name: z.string(),
  description: z.string().optional(),
  arguments: z
    .array(
      z.object({
        name: z.string(),
        description: z.string().optional(),
        required: z.boolean().optional(),
      })
    )
    .optional(),
});

// ============================================================================
// Helper Functions
// ============================================================================

let requestIdCounter = 0;

/**
 * Create a JSON-RPC request
 */
export function createRequest<T>(method: string, params?: T): JsonRpcRequest<T | undefined> {
  const request: JsonRpcRequest<T | undefined> = {
    jsonrpc: JSONRPC_VERSION,
    id: ++requestIdCounter,
    method,
  };
  if (params !== undefined) {
    request.params = params;
  }
  return request;
}

/**
 * Create a JSON-RPC notification
 */
export function createNotification<T>(
  method: string,
  params?: T
): JsonRpcNotification<T | undefined> {
  const notification: JsonRpcNotification<T | undefined> = {
    jsonrpc: JSONRPC_VERSION,
    method,
  };
  if (params !== undefined) {
    notification.params = params;
  }
  return notification;
}

/**
 * Create a JSON-RPC success response
 */
export function createSuccessResponse<T>(id: RequestId, result: T): JsonRpcSuccessResponse<T> {
  return {
    jsonrpc: JSONRPC_VERSION,
    id,
    result,
  };
}

/**
 * Create a JSON-RPC error response
 */
export function createErrorResponse(
  id: RequestId | null,
  code: number,
  message: string,
  data?: unknown
): JsonRpcErrorResponse {
  return {
    jsonrpc: JSONRPC_VERSION,
    id,
    error: { code, message, data },
  };
}

/**
 * Check if a response is an error
 */
export function isErrorResponse(response: JsonRpcResponse): response is JsonRpcErrorResponse {
  return "error" in response;
}

/**
 * Check if a message is a notification
 */
export function isNotification(message: JsonRpcMessage): message is JsonRpcNotification {
  return !("id" in message);
}

/**
 * Check if a message is a request
 */
export function isRequest(message: JsonRpcMessage): message is JsonRpcRequest {
  return "id" in message && "method" in message;
}

/**
 * Check if a message is a response
 */
export function isResponse(message: JsonRpcMessage): message is JsonRpcResponse {
  return "id" in message && ("result" in message || "error" in message);
}
