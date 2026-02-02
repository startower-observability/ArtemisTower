/**
 * Tool Registry
 *
 * Manages tool definitions with versioning, validation, and execution.
 */

import type { ToolDefinition, ToolResult } from "@artemis/core";
import { type TokenStore, VAULT_TOKEN_REGEX, detokenize, parseToken } from "@artemis/core/security";
import type { VaultService } from "@artemis/vault";
import { z } from "zod";

// Tool handler function type
export type ToolHandler = (
  args: Record<string, unknown>,
  context?: ToolExecutionContext
) => Promise<ToolResult>;

export type OperationMode = "full" | "minimal" | "emergency";

export interface ToolExecutionContext {
  operationMode: OperationMode;
  availableTools: string[];
}

const ESSENTIAL_TOOLS = ["read_file", "write_file", "list_directory", "think"];
const OPTIONAL_TOOLS = [
  "web_search",
  "browser_fetch",
  "shell",
  "transcribe_audio",
  "synthesize_speech",
];

// Registered tool with handler
export interface RegisteredTool {
  definition: ToolDefinition;
  handler: ToolHandler;
  enabled: boolean;
  callCount: number;
  lastCalledAt?: number;
}

// Tool registry interface
export interface ToolRegistry {
  /** Register a tool */
  register(definition: ToolDefinition, handler: ToolHandler): void;

  /** Unregister a tool */
  unregister(name: string): boolean;

  /** Get a tool by name */
  get(name: string): RegisteredTool | undefined;

  /** Get all tools */
  getAll(): RegisteredTool[];

  /** Get all enabled tool definitions (for LLM) */
  getDefinitions(): ToolDefinition[];

  /** Enable a tool */
  enable(name: string): boolean;

  /** Disable a tool */
  disable(name: string): boolean;

  /** Execute a tool */
  execute(name: string, args: Record<string, unknown>): Promise<ToolResult>;

  /** Set the operation mode for tool availability */
  setOperationMode(mode: OperationMode): void;

  /** Check if a tool is available in current mode */
  isToolAvailable(name: string): boolean;

  /** Check if a tool exists */
  has(name: string): boolean;

  /** Get tool count */
  count(): number;
}

export interface ToolRegistryOptions {
  tokenStore?: TokenStore;
  vault?: VaultService;
}

async function detokenizeArgs(
  args: Record<string, unknown>,
  tokenStore?: TokenStore,
  vault?: VaultService
): Promise<Record<string, unknown>> {
  const detokenized = JSON.parse(JSON.stringify(args));
  const sessionDetokenized = tokenStore
    ? (detokenize(detokenized, tokenStore) as Record<string, unknown>)
    : detokenized;

  const walkAndReplace = async (obj: unknown): Promise<unknown> => {
    if (typeof obj === "string") {
      const tokens = obj.match(VAULT_TOKEN_REGEX);
      if (!tokens) return obj;

      let result = obj;
      for (const token of tokens) {
        const parsed = parseToken(token);
        if (!parsed?.isValid) continue;

        let value = tokenStore?.get(token) ?? null;
        if (!value && vault) {
          value = await vault.get(parsed.key);
        }

        if (value) {
          result = result.replace(token, value);
        } else {
          console.warn(`Unable to resolve vault token: ${token}`);
        }
      }
      return result;
    }

    if (Array.isArray(obj)) {
      return Promise.all(obj.map((entry) => walkAndReplace(entry)));
    }

    if (obj && typeof obj === "object") {
      const entries = await Promise.all(
        Object.entries(obj).map(async ([key, value]) => [key, await walkAndReplace(value)])
      );
      return Object.fromEntries(entries);
    }

    return obj;
  };

  return (await walkAndReplace(sessionDetokenized)) as Record<string, unknown>;
}

// Tool parameter schema
export const ToolParameterSchema = z.object({
  type: z.enum(["string", "number", "boolean", "object", "array"]),
  description: z.string().optional(),
  required: z.boolean().optional(),
  default: z.unknown().optional(),
  enum: z.array(z.unknown()).optional(),
});

export type ToolParameter = z.infer<typeof ToolParameterSchema>;

/**
 * Create a new tool registry
 */
export function createToolRegistry(options: ToolRegistryOptions = {}): ToolRegistry {
  const tools = new Map<string, RegisteredTool>();
  const tokenStore = options.tokenStore;
  const vault = options.vault;
  const unavailableTools = new Set<string>();
  let operationMode: OperationMode = "full";

  const getToolCategory = (name: string): ToolDefinition["category"] => {
    if (ESSENTIAL_TOOLS.includes(name)) return "essential";
    if (OPTIONAL_TOOLS.includes(name)) return "optional";
    return undefined;
  };

  const getAvailableToolNames = (): string[] =>
    Array.from(tools.values())
      .filter((tool) => tool.enabled && !unavailableTools.has(tool.definition.name))
      .filter((tool) => !(operationMode !== "full" && tool.definition.category === "optional"))
      .map((tool) => tool.definition.name);

  const handleUnavailableTool = (definition: ToolDefinition): ToolResult => {
    const behavior = definition.degradedBehavior ?? "fallback";

    if (behavior === "skip") {
      return { success: true, result: null, output: null, skipped: true };
    }

    if (behavior === "error") {
      return { success: false, error: `Tool "${definition.name}" is currently unavailable` };
    }

    return {
      success: true,
      result:
        definition.fallbackMessage ??
        `The ${definition.name} tool is temporarily unavailable. Please try again later or use an alternative approach.`,
      output:
        definition.fallbackMessage ??
        `The ${definition.name} tool is temporarily unavailable. Please try again later or use an alternative approach.`,
      degraded: true,
    };
  };

  return {
    register(definition: ToolDefinition, handler: ToolHandler): void {
      const existing = tools.get(definition.name);
      if (existing) {
        // Check version - only allow upgrade
        if (definition.version <= existing.definition.version) {
          throw new Error(
            `Tool "${definition.name}" v${existing.definition.version} is already registered. ` +
              `Cannot register v${definition.version}.`
          );
        }
      }

      const resolvedCategory =
        definition.category ?? getToolCategory(definition.name) ?? "optional";
      const normalizedDefinition = { ...definition, category: resolvedCategory };

      if (operationMode !== "full" && resolvedCategory === "optional") {
        unavailableTools.add(definition.name);
      }

      tools.set(definition.name, {
        definition: normalizedDefinition,
        handler,
        enabled: true,
        callCount: 0,
      });
    },

    unregister(name: string): boolean {
      return tools.delete(name);
    },

    get(name: string): RegisteredTool | undefined {
      return tools.get(name);
    },

    getAll(): RegisteredTool[] {
      return Array.from(tools.values());
    },

    getDefinitions(): ToolDefinition[] {
      return Array.from(tools.values())
        .filter((t) => t.enabled)
        .filter((t) => !unavailableTools.has(t.definition.name))
        .filter((t) => !(operationMode !== "full" && t.definition.category === "optional"))
        .map((t) => t.definition);
    },

    enable(name: string): boolean {
      const tool = tools.get(name);
      if (!tool) return false;
      tool.enabled = true;
      return true;
    },

    disable(name: string): boolean {
      const tool = tools.get(name);
      if (!tool) return false;
      tool.enabled = false;
      return true;
    },

    async execute(name: string, args: Record<string, unknown>): Promise<ToolResult> {
      const tool = tools.get(name);

      if (!tool) {
        return {
          success: false,
          error: `Tool "${name}" not found`,
        };
      }

      if (!tool.enabled) {
        return {
          success: false,
          error: `Tool "${name}" is disabled`,
        };
      }

      if (!this.isToolAvailable(name)) {
        return handleUnavailableTool(tool.definition);
      }

      try {
        // Validate arguments against schema
        const schema = tool.definition.parameters as Record<string, unknown>;
        const validationErrors = validateToolArgs(args, schema);

        if (validationErrors.length > 0) {
          return {
            success: false,
            error: `Invalid arguments: ${validationErrors.join(", ")}`,
          };
        }

        // Detokenize arguments before execution
        const detokenizedArgs = await detokenizeArgs(args, tokenStore, vault);

        // Execute the tool
        const result = await tool.handler(detokenizedArgs, {
          operationMode,
          availableTools: getAvailableToolNames(),
        });

        // Update stats
        tool.callCount++;
        tool.lastCalledAt = Date.now();

        return result;
      } catch (error) {
        return {
          success: false,
          error: error instanceof Error ? error.message : String(error),
        };
      }
    },

    setOperationMode(mode: OperationMode): void {
      operationMode = mode;
      unavailableTools.clear();

      if (mode === "minimal" || mode === "emergency") {
        for (const tool of tools.values()) {
          if (tool.definition.category === "optional") {
            unavailableTools.add(tool.definition.name);
          }
        }
      }
    },

    isToolAvailable(name: string): boolean {
      if (unavailableTools.has(name)) return false;
      const tool = tools.get(name);
      if (!tool) return false;
      if (operationMode !== "full" && tool.definition.category === "optional") return false;
      return true;
    },

    has(name: string): boolean {
      return tools.has(name);
    },

    count(): number {
      return tools.size;
    },
  };
}

/**
 * Validate tool arguments against schema
 */
function validateToolArgs(
  args: Record<string, unknown>,
  schema: Record<string, unknown>
): string[] {
  const errors: string[] = [];
  const properties = (schema.properties as Record<string, ToolParameter>) ?? {};
  const required = (schema.required as string[]) ?? [];

  // Check required parameters
  for (const param of required) {
    if (!(param in args) || args[param] === undefined) {
      errors.push(`Missing required parameter: ${param}`);
    }
  }

  // Validate types
  for (const [name, value] of Object.entries(args)) {
    const paramSchema = properties[name];
    if (!paramSchema) continue;

    const expectedType = paramSchema.type;
    const actualType = Array.isArray(value) ? "array" : typeof value;

    if (expectedType && actualType !== expectedType) {
      // Allow number for string (will be converted)
      if (!(expectedType === "string" && actualType === "number")) {
        errors.push(`Parameter "${name}" expected ${expectedType}, got ${actualType}`);
      }
    }

    // Check enum values
    if (paramSchema.enum && !paramSchema.enum.includes(value)) {
      errors.push(`Parameter "${name}" must be one of: ${paramSchema.enum.join(", ")}`);
    }
  }

  return errors;
}

/**
 * Helper to create a tool definition
 */
export function defineTool(config: {
  name: string;
  description: string;
  parameters: Record<string, ToolParameter>;
  required?: string[];
  version?: string;
  source?: ToolDefinition["source"];
  category?: ToolDefinition["category"];
  fallbackMessage?: string;
  degradedBehavior?: ToolDefinition["degradedBehavior"];
}): ToolDefinition {
  return {
    name: config.name,
    description: config.description,
    parameters: {
      type: "object",
      properties: config.parameters,
      required: config.required ?? [],
    },
    version: config.version ?? "1.0.0",
    source: config.source ?? "builtin",
    ...(config.category ? { category: config.category } : {}),
    ...(config.fallbackMessage ? { fallbackMessage: config.fallbackMessage } : {}),
    ...(config.degradedBehavior ? { degradedBehavior: config.degradedBehavior } : {}),
  };
}
