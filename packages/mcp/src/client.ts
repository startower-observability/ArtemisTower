/**
 * MCP Client
 *
 * A client for connecting to Model Context Protocol (MCP) servers.
 * Supports both stdio and HTTP transports.
 */

// Tool definition type (simplified to avoid cross-package import issues)
export interface MCPToolDefinition {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
  source: "mcp";
  version: string;
}
import type {
  HttpTransportConfig,
  MCPTransport,
  StdioTransportConfig,
  TransportState,
} from "./transport.js";
import {
  createHttpTransport,
  createRequestManager,
  createStdioTransport,
  recommendTransport,
} from "./transport.js";
import {
  type CallToolResult,
  type ClientCapabilities,
  type GetPromptResult,
  type Implementation,
  type InitializeParams,
  type InitializeResult,
  type JsonRpcMessage,
  type JsonRpcResponse,
  type ListPromptsResult,
  type ListResourcesResult,
  type ListToolsResult,
  MCPMethod,
  type MCPPrompt,
  type MCPResource,
  type MCPTool,
  MCP_PROTOCOL_VERSION,
  type ReadResourceResult,
  type RequestId,
  type ServerCapabilities,
  createNotification,
  createRequest,
  isErrorResponse,
  isNotification,
  isResponse,
} from "./types.js";

// ============================================================================
// Client Types
// ============================================================================

/** MCP Client configuration */
export interface MCPClientConfig {
  /** Client name */
  name: string;
  /** Client version */
  version: string;
  /** Server connection - command string or URL */
  server: string | StdioTransportConfig | HttpTransportConfig;
  /** Request timeout in milliseconds */
  timeout?: number;
  /** Client capabilities */
  capabilities?: ClientCapabilities;
}

/** MCP Client state */
export type MCPClientState = "disconnected" | "connecting" | "initializing" | "ready" | "error";

/** MCP Client events */
export interface MCPClientEvents {
  onStateChange?: (state: MCPClientState) => void;
  onToolsChanged?: (tools: MCPTool[]) => void;
  onResourcesChanged?: (resources: MCPResource[]) => void;
  onPromptsChanged?: (prompts: MCPPrompt[]) => void;
  onError?: (error: Error) => void;
}

/** MCP Client interface */
export interface MCPClient {
  /** Client configuration */
  readonly config: MCPClientConfig;
  /** Current client state */
  readonly state: MCPClientState;
  /** Server info (available after initialization) */
  readonly serverInfo: Implementation | null;
  /** Server capabilities (available after initialization) */
  readonly serverCapabilities: ServerCapabilities | null;

  /** Connect and initialize the client */
  connect(): Promise<void>;

  /** Disconnect from the server */
  disconnect(): Promise<void>;

  /** List available tools */
  listTools(): Promise<MCPTool[]>;

  /** Call a tool */
  callTool(name: string, args?: Record<string, unknown>): Promise<CallToolResult>;

  /** List available resources */
  listResources(): Promise<MCPResource[]>;

  /** Read a resource */
  readResource(uri: string): Promise<ReadResourceResult>;

  /** List available prompts */
  listPrompts(): Promise<MCPPrompt[]>;

  /** Get a prompt */
  getPrompt(name: string, args?: Record<string, string>): Promise<GetPromptResult>;

  /** Set event handlers */
  setHandlers(handlers: MCPClientEvents): void;

  /** Convert MCP tools to MCPToolDefinitions */
  getToolDefinitions(): MCPToolDefinition[];

  /** Get cached resources (from last listResources call) */
  getCachedResources(): MCPResource[];

  /** Get cached prompts (from last listPrompts call) */
  getCachedPrompts(): MCPPrompt[];
}

// ============================================================================
// Client Implementation
// ============================================================================

/**
 * Create a new MCP client
 */
export function createMCPClient(config: MCPClientConfig): MCPClient {
  let state: MCPClientState = "disconnected";
  let handlers: MCPClientEvents = {};
  let transport: MCPTransport | null = null;
  let serverInfo: Implementation | null = null;
  let serverCapabilities: ServerCapabilities | null = null;

  // Cache for tools, resources, prompts
  let cachedTools: MCPTool[] = [];
  let cachedResources: MCPResource[] = [];
  let cachedPrompts: MCPPrompt[] = [];

  const requestManager = createRequestManager(config.timeout ?? 30000);

  const setState = (newState: MCPClientState) => {
    state = newState;
    handlers.onStateChange?.(newState);
  };

  const createTransport = (): MCPTransport => {
    const server = config.server;

    if (typeof server === "string") {
      const transportType = recommendTransport(server);
      if (transportType === "http") {
        return createHttpTransport({ baseUrl: server });
      }
      return createStdioTransport({ command: server });
    }

    if ("command" in server) {
      return createStdioTransport(server);
    }

    return createHttpTransport(server);
  };

  const sendRequest = async <T>(method: string, params?: unknown): Promise<T> => {
    if (!transport || transport.state !== "connected") {
      throw new Error("Client not connected");
    }

    const request = createRequest(method, params);
    const responsePromise = requestManager.track<T>(request.id);

    await transport.send(request);
    return responsePromise;
  };

  const handleMessage = (message: JsonRpcMessage) => {
    // Handle responses
    if (isResponse(message)) {
      const response = message as JsonRpcResponse;
      if (isErrorResponse(response)) {
        requestManager.reject(
          response.id as RequestId,
          new Error(`MCP error ${response.error.code}: ${response.error.message}`)
        );
      } else {
        requestManager.resolve(response.id, response.result);
      }
      return;
    }

    // Handle notifications
    if (isNotification(message)) {
      switch (message.method) {
        case MCPMethod.ToolsListChanged:
          // Refresh tools cache
          client.listTools().then((tools) => {
            cachedTools = tools;
            handlers.onToolsChanged?.(tools);
          });
          break;
        case MCPMethod.ResourceListChanged:
          // Refresh resources cache
          client.listResources().then((resources) => {
            cachedResources = resources;
            handlers.onResourcesChanged?.(resources);
          });
          break;
        case MCPMethod.PromptsListChanged:
          // Refresh prompts cache
          client.listPrompts().then((prompts) => {
            cachedPrompts = prompts;
            handlers.onPromptsChanged?.(prompts);
          });
          break;
      }
    }
  };

  const client: MCPClient = {
    get config() {
      return config;
    },

    get state() {
      return state;
    },

    get serverInfo() {
      return serverInfo;
    },

    get serverCapabilities() {
      return serverCapabilities;
    },

    async connect(): Promise<void> {
      if (state === "ready" || state === "connecting" || state === "initializing") {
        return;
      }

      setState("connecting");

      try {
        // Create and connect transport
        transport = createTransport();
        transport.setHandlers({
          onMessage: handleMessage,
          onError: (error) => handlers.onError?.(error),
          onClose: () => {
            setState("disconnected");
            requestManager.cancelAll("Connection closed");
          },
          onStateChange: (transportState: TransportState) => {
            if (transportState === "error") {
              setState("error");
            }
          },
        });

        await transport.connect();

        // Initialize the MCP session
        setState("initializing");

        const initParams: InitializeParams = {
          protocolVersion: MCP_PROTOCOL_VERSION,
          clientInfo: {
            name: config.name,
            version: config.version,
          },
          capabilities: config.capabilities ?? {},
        };

        const initResult = await sendRequest<InitializeResult>(MCPMethod.Initialize, initParams);

        serverInfo = initResult.serverInfo;
        serverCapabilities = initResult.capabilities;

        // Send initialized notification
        const initializedNotification = createNotification(MCPMethod.Initialized);
        await transport.send(initializedNotification);

        // Pre-fetch tools, resources, prompts if supported
        const fetchPromises: Promise<unknown>[] = [];

        if (serverCapabilities.tools) {
          fetchPromises.push(
            client.listTools().then((tools) => {
              cachedTools = tools;
            })
          );
        }

        if (serverCapabilities.resources) {
          fetchPromises.push(
            client.listResources().then((resources) => {
              cachedResources = resources;
            })
          );
        }

        if (serverCapabilities.prompts) {
          fetchPromises.push(
            client.listPrompts().then((prompts) => {
              cachedPrompts = prompts;
            })
          );
        }

        await Promise.all(fetchPromises);

        setState("ready");
      } catch (error) {
        setState("error");
        throw error;
      }
    },

    async disconnect(): Promise<void> {
      if (state === "disconnected") {
        return;
      }

      requestManager.cancelAll("Client disconnecting");

      if (transport) {
        await transport.disconnect();
        transport = null;
      }

      serverInfo = null;
      serverCapabilities = null;
      cachedTools = [];
      cachedResources = [];
      cachedPrompts = [];

      setState("disconnected");
    },

    async listTools(): Promise<MCPTool[]> {
      if (state !== "ready" && state !== "initializing") {
        throw new Error("Client not ready");
      }

      const result = await sendRequest<ListToolsResult>(MCPMethod.ListTools);
      cachedTools = result.tools;
      return result.tools;
    },

    async callTool(name: string, args?: Record<string, unknown>): Promise<CallToolResult> {
      if (state !== "ready") {
        throw new Error("Client not ready");
      }

      return sendRequest<CallToolResult>(MCPMethod.CallTool, { name, arguments: args });
    },

    async listResources(): Promise<MCPResource[]> {
      if (state !== "ready" && state !== "initializing") {
        throw new Error("Client not ready");
      }

      const result = await sendRequest<ListResourcesResult>(MCPMethod.ListResources);
      cachedResources = result.resources;
      return result.resources;
    },

    async readResource(uri: string): Promise<ReadResourceResult> {
      if (state !== "ready") {
        throw new Error("Client not ready");
      }

      return sendRequest<ReadResourceResult>(MCPMethod.ReadResource, { uri });
    },

    async listPrompts(): Promise<MCPPrompt[]> {
      if (state !== "ready" && state !== "initializing") {
        throw new Error("Client not ready");
      }

      const result = await sendRequest<ListPromptsResult>(MCPMethod.ListPrompts);
      cachedPrompts = result.prompts;
      return result.prompts;
    },

    async getPrompt(name: string, args?: Record<string, string>): Promise<GetPromptResult> {
      if (state !== "ready") {
        throw new Error("Client not ready");
      }

      return sendRequest<GetPromptResult>(MCPMethod.GetPrompt, { name, arguments: args });
    },

    setHandlers(newHandlers: MCPClientEvents): void {
      handlers = newHandlers;
    },

    getToolDefinitions(): MCPToolDefinition[] {
      return cachedTools.map((tool) => ({
        name: tool.name,
        description: tool.description ?? "",
        parameters: tool.inputSchema as unknown as Record<string, unknown>,
        source: "mcp" as const,
        version: "1.0.0",
      }));
    },

    getCachedResources(): MCPResource[] {
      return cachedResources;
    },

    getCachedPrompts(): MCPPrompt[] {
      return cachedPrompts;
    },
  };

  return client;
}

// ============================================================================
// Multi-Server Manager
// ============================================================================

/** Configuration for multiple MCP servers */
export interface MCPServerConfig {
  /** Unique identifier for this server */
  id: string;
  /** Server connection - command string or URL */
  server: string | StdioTransportConfig | HttpTransportConfig;
  /** Whether to auto-connect on startup */
  autoConnect?: boolean;
  /** Tool name prefix to avoid conflicts */
  toolPrefix?: string;
}

/** MCP Manager for handling multiple servers */
export interface MCPManager {
  /** Add a server configuration */
  addServer(config: MCPServerConfig): void;

  /** Remove a server */
  removeServer(id: string): Promise<void>;

  /** Connect to a specific server */
  connectServer(id: string): Promise<void>;

  /** Disconnect from a specific server */
  disconnectServer(id: string): Promise<void>;

  /** Connect to all configured servers */
  connectAll(): Promise<void>;

  /** Disconnect from all servers */
  disconnectAll(): Promise<void>;

  /** Get a specific client */
  getClient(id: string): MCPClient | undefined;

  /** Get all connected clients */
  getConnectedClients(): MCPClient[];

  /** Get all tools from all connected servers */
  getAllTools(): MCPTool[];

  /** Get all tool definitions for ToolRegistry */
  getAllToolDefinitions(): MCPToolDefinition[];

  /** Call a tool by name (searches all connected servers) */
  callTool(name: string, args?: Record<string, unknown>): Promise<CallToolResult>;
}

/**
 * Create an MCP manager for handling multiple servers
 */
export function createMCPManager(clientName: string, clientVersion: string): MCPManager {
  const servers = new Map<string, MCPServerConfig>();
  const clients = new Map<string, MCPClient>();
  const toolToServer = new Map<string, string>(); // tool name -> server id

  const updateToolMapping = () => {
    toolToServer.clear();
    for (const [serverId, client] of clients) {
      if (client.state === "ready") {
        const serverConfig = servers.get(serverId);
        const prefix = serverConfig?.toolPrefix ?? "";
        for (const tool of client.getToolDefinitions()) {
          const toolName = prefix ? `${prefix}_${tool.name}` : tool.name;
          toolToServer.set(toolName, serverId);
        }
      }
    }
  };

  return {
    addServer(config: MCPServerConfig): void {
      if (servers.has(config.id)) {
        throw new Error(`Server with id "${config.id}" already exists`);
      }
      servers.set(config.id, config);
    },

    async removeServer(id: string): Promise<void> {
      const client = clients.get(id);
      if (client) {
        await client.disconnect();
        clients.delete(id);
      }
      servers.delete(id);
      updateToolMapping();
    },

    async connectServer(id: string): Promise<void> {
      const config = servers.get(id);
      if (!config) {
        throw new Error(`Server with id "${id}" not found`);
      }

      let client = clients.get(id);
      if (!client) {
        client = createMCPClient({
          name: clientName,
          version: clientVersion,
          server: config.server,
        });
        clients.set(id, client);
      }

      await client.connect();
      updateToolMapping();
    },

    async disconnectServer(id: string): Promise<void> {
      const client = clients.get(id);
      if (client) {
        await client.disconnect();
        updateToolMapping();
      }
    },

    async connectAll(): Promise<void> {
      const connectPromises: Promise<void>[] = [];
      for (const [id, config] of servers) {
        if (config.autoConnect !== false) {
          connectPromises.push(this.connectServer(id));
        }
      }
      await Promise.allSettled(connectPromises);
    },

    async disconnectAll(): Promise<void> {
      const disconnectPromises: Promise<void>[] = [];
      for (const client of clients.values()) {
        disconnectPromises.push(client.disconnect());
      }
      await Promise.allSettled(disconnectPromises);
      clients.clear();
      toolToServer.clear();
    },

    getClient(id: string): MCPClient | undefined {
      return clients.get(id);
    },

    getConnectedClients(): MCPClient[] {
      return Array.from(clients.values()).filter((client) => client.state === "ready");
    },

    getAllTools(): MCPTool[] {
      const allTools: MCPTool[] = [];
      for (const [serverId, client] of clients) {
        if (client.state === "ready") {
          const serverConfig = servers.get(serverId);
          const prefix = serverConfig?.toolPrefix ?? "";
          for (const def of client.getToolDefinitions()) {
            allTools.push({
              name: prefix ? `${prefix}_${def.name}` : def.name,
              description: def.description,
              inputSchema: def.parameters as unknown as MCPTool["inputSchema"],
            });
          }
        }
      }
      return allTools;
    },

    getAllToolDefinitions(): MCPToolDefinition[] {
      const allDefs: MCPToolDefinition[] = [];
      for (const [serverId, client] of clients) {
        if (client.state === "ready") {
          const serverConfig = servers.get(serverId);
          const prefix = serverConfig?.toolPrefix ?? "";
          for (const def of client.getToolDefinitions()) {
            allDefs.push({
              ...def,
              name: prefix ? `${prefix}_${def.name}` : def.name,
            });
          }
        }
      }
      return allDefs;
    },

    async callTool(name: string, args?: Record<string, unknown>): Promise<CallToolResult> {
      const serverId = toolToServer.get(name);
      if (!serverId) {
        return {
          content: [{ type: "text", text: `Tool "${name}" not found` }],
          isError: true,
        };
      }

      const client = clients.get(serverId);
      if (!client || client.state !== "ready") {
        return {
          content: [{ type: "text", text: `Server for tool "${name}" is not connected` }],
          isError: true,
        };
      }

      // Remove prefix if present
      const serverConfig = servers.get(serverId);
      const prefix = serverConfig?.toolPrefix ?? "";
      const actualToolName =
        prefix && name.startsWith(`${prefix}_`) ? name.slice(prefix.length + 1) : name;

      return client.callTool(actualToolName, args);
    },
  };
}
