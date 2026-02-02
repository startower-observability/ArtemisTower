/**
 * MCP ToolRegistry Integration
 *
 * Helper functions for integrating MCP tools with Artemis ToolRegistry.
 */

// Define ToolResult locally to avoid cross-package import issues
export interface ToolResult {
  success: boolean;
  result?: unknown;
  output?: unknown;
  error?: string;
  skipped?: boolean;
  degraded?: boolean;
}

import type { MCPClient, MCPManager, MCPToolDefinition } from "./client.js";
import type { CallToolResult, TextContent } from "./types.js";

/**
 * Convert MCP CallToolResult to Artemis ToolResult
 */
export function mcpResultToToolResult(mcpResult: CallToolResult): ToolResult {
  if (mcpResult.isError) {
    // Extract error message from content
    const errorText = mcpResult.content
      .filter((c): c is TextContent => c.type === "text")
      .map((c) => c.text)
      .join("\n");
    return {
      success: false,
      error: errorText || "MCP tool execution failed",
    };
  }

  // Extract text content for output
  const textContent = mcpResult.content
    .filter((c): c is TextContent => c.type === "text")
    .map((c) => c.text)
    .join("\n");

  // Check if there's non-text content
  const hasNonTextContent = mcpResult.content.some((c) => c.type !== "text");

  return {
    success: true,
    result: hasNonTextContent ? mcpResult.content : textContent,
    output: hasNonTextContent ? mcpResult.content : textContent,
  };
}

/**
 * Create a tool handler that wraps an MCP client call
 */
export function createMCPToolHandler(
  client: MCPClient,
  toolName: string
): (args: Record<string, unknown>) => Promise<ToolResult> {
  return async (args: Record<string, unknown>): Promise<ToolResult> => {
    try {
      const result = await client.callTool(toolName, args);
      return mcpResultToToolResult(result);
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  };
}

/**
 * Create a tool handler that wraps an MCP manager call (searches all servers)
 */
export function createMCPManagerToolHandler(
  manager: MCPManager,
  toolName: string
): (args: Record<string, unknown>) => Promise<ToolResult> {
  return async (args: Record<string, unknown>): Promise<ToolResult> => {
    try {
      const result = await manager.callTool(toolName, args);
      return mcpResultToToolResult(result);
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  };
}

/**
 * Register all tools from an MCP client with a ToolRegistry
 *
 * @param client - The MCP client
 * @param registry - The ToolRegistry to register tools with
 * @param prefix - Optional prefix to add to tool names
 */
export function registerMCPTools(
  client: MCPClient,
  registry: {
    register: (
      definition: MCPToolDefinition,
      handler: (args: Record<string, unknown>) => Promise<ToolResult>
    ) => void;
  },
  prefix?: string
): void {
  const tools = client.getToolDefinitions();

  for (const tool of tools) {
    const toolName = prefix ? `${prefix}_${tool.name}` : tool.name;
    const definition: MCPToolDefinition = {
      ...tool,
      name: toolName,
    };
    const handler = createMCPToolHandler(client, tool.name);
    registry.register(definition, handler);
  }
}

/**
 * Register all tools from an MCP manager with a ToolRegistry
 *
 * @param manager - The MCP manager
 * @param registry - The ToolRegistry to register tools with
 */
export function registerMCPManagerTools(
  manager: MCPManager,
  registry: {
    register: (
      definition: MCPToolDefinition,
      handler: (args: Record<string, unknown>) => Promise<ToolResult>
    ) => void;
  }
): void {
  const tools = manager.getAllToolDefinitions();

  for (const tool of tools) {
    const handler = createMCPManagerToolHandler(manager, tool.name);
    registry.register(tool, handler);
  }
}

/**
 * Options for auto-registering MCP tools
 */
export interface AutoRegisterOptions {
  /** Refresh tools when list changes */
  refreshOnChange?: boolean;
  /** Callback when tools are registered */
  onRegister?: (tools: MCPToolDefinition[]) => void;
  /** Callback when registration fails */
  onError?: (error: Error) => void;
}

/**
 * Set up automatic tool registration from an MCP client
 * This will register tools and optionally refresh when the list changes
 */
export function setupAutoRegister(
  client: MCPClient,
  registry: {
    register: (
      definition: MCPToolDefinition,
      handler: (args: Record<string, unknown>) => Promise<ToolResult>
    ) => void;
    unregister: (name: string) => boolean;
  },
  options: AutoRegisterOptions = {}
): { unsubscribe: () => void } {
  const { refreshOnChange = true, onRegister, onError } = options;

  // Track registered tool names for cleanup
  let registeredTools: string[] = [];

  const registerTools = () => {
    try {
      // Unregister old tools
      for (const name of registeredTools) {
        registry.unregister(name);
      }
      registeredTools = [];

      // Register new tools
      const tools = client.getToolDefinitions();
      for (const tool of tools) {
        const handler = createMCPToolHandler(client, tool.name);
        registry.register(tool, handler);
        registeredTools.push(tool.name);
      }

      onRegister?.(tools);
    } catch (error) {
      onError?.(error instanceof Error ? error : new Error(String(error)));
    }
  };

  // Initial registration
  if (client.state === "ready") {
    registerTools();
  }

  // Set up change handler if requested
  if (refreshOnChange) {
    client.setHandlers({
      onToolsChanged: () => {
        registerTools();
      },
      onStateChange: (state) => {
        if (state === "ready") {
          registerTools();
        } else if (state === "disconnected") {
          // Unregister all tools on disconnect
          for (const name of registeredTools) {
            registry.unregister(name);
          }
          registeredTools = [];
        }
      },
    });
  }

  return {
    unsubscribe: () => {
      // Unregister all tools
      for (const name of registeredTools) {
        registry.unregister(name);
      }
      registeredTools = [];
    },
  };
}
