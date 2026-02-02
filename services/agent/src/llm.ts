/**
 * LLM Provider Integration
 *
 * Uses Vercel AI SDK to interact with various LLM providers.
 * Includes circuit breaker support for resilient API calls.
 */

import { createAnthropic } from "@ai-sdk/anthropic";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createOpenAI } from "@ai-sdk/openai";
import type { ToolDefinition } from "@artemis/core";
import { type CircuitBreaker, CircuitOpenError, createCircuitBreaker } from "@artemis/core";
import { type CoreMessage, type ToolCallPart, generateText, streamText, tool } from "ai";
import type { LLMProviderConfig, TokenUsage, ToolCall } from "./types.js";

// LLM response
export interface LLMResponse {
  content: string;
  toolCalls: ToolCall[];
  tokenUsage: TokenUsage;
  finishReason: string;
}

// LLM provider interface
export interface LLMProvider {
  /** Generate a response */
  generate(options: {
    messages: CoreMessage[];
    tools?: ToolDefinition[];
    maxTokens?: number;
    temperature?: number;
    signal?: AbortSignal;
  }): Promise<LLMResponse>;

  /** Generate a streaming response */
  stream(options: {
    messages: CoreMessage[];
    tools?: ToolDefinition[];
    maxTokens?: number;
    temperature?: number;
    signal?: AbortSignal;
    onToken?: (token: string) => void;
    onToolCall?: (call: ToolCall) => void;
  }): Promise<LLMResponse>;
}

/**
 * Create an LLM provider from configuration
 */
export function createLLMProvider(config: LLMProviderConfig): LLMProvider {
  // Create the model based on provider
  const model = createModel(config);

  return {
    async generate(options) {
      // Build options object, only including defined values
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const generateOptions: any = {
        model,
        messages: options.messages,
        maxTokens: options.maxTokens ?? config.maxTokens,
        temperature: options.temperature ?? config.temperature,
      };

      if (options.signal) {
        generateOptions.abortSignal = options.signal;
      }

      if (options.tools && options.tools.length > 0) {
        generateOptions.tools = convertTools(options.tools);
      }

      const result = await generateText(generateOptions);

      return {
        content: result.text,
        toolCalls: extractToolCalls(result.toolCalls),
        tokenUsage: {
          promptTokens: result.usage?.promptTokens ?? 0,
          completionTokens: result.usage?.completionTokens ?? 0,
          totalTokens: result.usage?.totalTokens ?? 0,
        },
        finishReason: result.finishReason ?? "unknown",
      };
    },

    async stream(options) {
      // Build options object, only including defined values
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const streamOptions: any = {
        model,
        messages: options.messages,
        maxTokens: options.maxTokens ?? config.maxTokens,
        temperature: options.temperature ?? config.temperature,
      };

      if (options.signal) {
        streamOptions.abortSignal = options.signal;
      }

      if (options.tools && options.tools.length > 0) {
        streamOptions.tools = convertTools(options.tools);
      }

      const result = streamText(streamOptions);

      let content = "";
      const toolCalls: ToolCall[] = [];

      for await (const chunk of result.fullStream) {
        if (chunk.type === "text-delta") {
          content += chunk.textDelta;
          options.onToken?.(chunk.textDelta);
        } else if (chunk.type === "tool-call") {
          const toolCall: ToolCall = {
            id: chunk.toolCallId,
            name: chunk.toolName,
            arguments: chunk.args as Record<string, unknown>,
          };
          toolCalls.push(toolCall);
          options.onToolCall?.(toolCall);
        }
      }

      const usage = await result.usage;
      const finishReason = await result.finishReason;

      return {
        content,
        toolCalls,
        tokenUsage: {
          promptTokens: usage?.promptTokens ?? 0,
          completionTokens: usage?.completionTokens ?? 0,
          totalTokens: usage?.totalTokens ?? 0,
        },
        finishReason: finishReason ?? "unknown",
      };
    },
  };
}

/**
 * Create a model instance based on provider
 */
function createModel(config: LLMProviderConfig) {
  switch (config.provider) {
    case "openai": {
      const openaiOptions: Parameters<typeof createOpenAI>[0] = {};
      if (config.apiKey) openaiOptions.apiKey = config.apiKey;
      if (config.baseUrl) openaiOptions.baseURL = config.baseUrl;
      const openai = createOpenAI(openaiOptions);
      return openai(config.model);
    }

    case "anthropic": {
      const anthropicOptions: Parameters<typeof createAnthropic>[0] = {};
      if (config.apiKey) anthropicOptions.apiKey = config.apiKey;
      if (config.baseUrl) anthropicOptions.baseURL = config.baseUrl;
      const anthropic = createAnthropic(anthropicOptions);
      return anthropic(config.model);
    }

    case "google": {
      const googleOptions: Parameters<typeof createGoogleGenerativeAI>[0] = {};
      if (config.apiKey) googleOptions.apiKey = config.apiKey;
      if (config.baseUrl) googleOptions.baseURL = config.baseUrl;
      const google = createGoogleGenerativeAI(googleOptions);
      return google(config.model);
    }

    case "antigravity": {
      // Antigravity uses OpenAI-compatible API
      const openaiOptions: Parameters<typeof createOpenAI>[0] = {
        baseURL: config.baseUrl ?? "https://api.antigravity.dev/v1",
      };
      if (config.apiKey) openaiOptions.apiKey = config.apiKey;
      const openai = createOpenAI(openaiOptions);
      return openai(config.model);
    }

    default:
      throw new Error(`Unknown provider: ${config.provider}`);
  }
}

/**
 * Convert tool definitions to AI SDK format
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function convertTools(tools: ToolDefinition[]): Record<string, any> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const aiTools: Record<string, any> = {};

  for (const t of tools) {
    // Convert parameters to Zod-like schema
    const params = t.parameters as {
      type?: string;
      properties?: Record<string, unknown>;
      required?: string[];
    };

    aiTools[t.name] = tool({
      description: t.description,
      parameters: {
        type: "object",
        properties: params.properties ?? {},
        required: params.required ?? [],
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
      } as any,
    });
  }

  return aiTools;
}

/**
 * Extract tool calls from AI SDK response
 */
function extractToolCalls(toolCalls?: ToolCallPart[]): ToolCall[] {
  if (!toolCalls) return [];

  return toolCalls.map((call) => ({
    id: call.toolCallId,
    name: call.toolName,
    arguments: call.args as Record<string, unknown>,
  }));
}

/**
 * Convert LLMMessage to CoreMessage
 */
export function toLLMMessages(
  messages: Array<{ role: string; content: string; name?: string; toolCallId?: string }>
): CoreMessage[] {
  return messages.map((msg) => {
    if (msg.role === "system") {
      return { role: "system" as const, content: msg.content };
    }
    if (msg.role === "user") {
      return { role: "user" as const, content: msg.content };
    }
    if (msg.role === "assistant") {
      return { role: "assistant" as const, content: msg.content };
    }
    if (msg.role === "tool") {
      return {
        role: "tool" as const,
        content: [
          {
            type: "tool-result" as const,
            toolCallId: msg.toolCallId ?? "",
            toolName: msg.name ?? "",
            result: msg.content,
          },
        ],
      };
    }
    // Default to user
    return { role: "user" as const, content: msg.content };
  });
}

/**
 * Circuit breaker options for LLM providers
 */
export interface LLMCircuitBreakerOptions {
  /** Enable circuit breaker (default: true) */
  enabled?: boolean;
  /** Number of failures before opening circuit (default: 3) */
  failureThreshold?: number;
  /** Number of successes in half-open to close circuit (default: 2) */
  successThreshold?: number;
  /** Time in ms to wait before trying half-open (default: 60000) */
  resetTimeoutMs?: number;
  /** Callback when state changes */
  onStateChange?: (
    state: "closed" | "open" | "half_open",
    previousState: "closed" | "open" | "half_open",
    provider: string
  ) => void;
}

/**
 * Create an LLM provider with circuit breaker protection
 */
export function createResilientLLMProvider(
  config: LLMProviderConfig,
  circuitOptions: LLMCircuitBreakerOptions = {}
): LLMProvider & { getCircuitBreaker: () => CircuitBreaker } {
  const baseProvider = createLLMProvider(config);

  if (circuitOptions.enabled === false) {
    return {
      ...baseProvider,
      getCircuitBreaker: () => {
        throw new Error("Circuit breaker is disabled");
      },
    };
  }

  const circuitBreakerOptions: Parameters<typeof createCircuitBreaker>[0] = {
    name: `llm:${config.provider}:${config.model}`,
    failureThreshold: circuitOptions.failureThreshold ?? 3,
    successThreshold: circuitOptions.successThreshold ?? 2,
    resetTimeoutMs: circuitOptions.resetTimeoutMs ?? 60_000,
    requestTimeoutMs: 120_000, // LLM calls can be slow
    onFailure: (error, name) => {
      console.warn(`[LLM Circuit] ${name} failure: ${error.message}`);
    },
  };

  if (circuitOptions.onStateChange) {
    circuitBreakerOptions.onStateChange = circuitOptions.onStateChange;
  }

  const circuitBreaker = createCircuitBreaker(circuitBreakerOptions);

  return {
    async generate(options) {
      return circuitBreaker.execute(() => baseProvider.generate(options));
    },

    async stream(options) {
      return circuitBreaker.execute(() => baseProvider.stream(options));
    },

    getCircuitBreaker() {
      return circuitBreaker;
    },
  };
}

// Re-export circuit breaker error for handling
export { CircuitOpenError };
