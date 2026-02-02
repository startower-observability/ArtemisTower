/**
 * Model Registry for ArtemisTower
 *
 * Defines available models for each LLM provider with their capabilities.
 */

import type { LLMProvider } from "../types/index.js";

// Re-export selector utilities
export * from "./selector.js";

/** Model tier/capability level */
export type ModelTier = "basic" | "standard" | "advanced" | "flagship";

/** Model capability flags */
export interface ModelCapabilities {
  vision: boolean;
  functionCalling: boolean;
  streaming: boolean;
  json: boolean;
  reasoning: boolean;
  codeExecution: boolean;
}

/** Model definition */
export interface ModelDefinition {
  id: string;
  name: string;
  provider: LLMProvider;
  tier: ModelTier;
  contextWindow: number;
  maxOutput: number;
  capabilities: ModelCapabilities;
  pricing: {
    input: number; // per 1M tokens
    output: number; // per 1M tokens
  };
  deprecated: boolean;
  recommended: boolean;
}

/** Provider with its models */
export interface ProviderModels {
  id: LLMProvider;
  name: string;
  envVar: string;
  baseUrl?: string;
  models: ModelDefinition[];
}

// Default capabilities for most models
const defaultCapabilities: ModelCapabilities = {
  vision: false,
  functionCalling: true,
  streaming: true,
  json: true,
  reasoning: false,
  codeExecution: false,
};

/**
 * OpenAI Models
 */
const openaiModels: ModelDefinition[] = [
  {
    id: "gpt-4o",
    name: "GPT-4o",
    provider: "openai",
    tier: "flagship",
    contextWindow: 128000,
    maxOutput: 16384,
    capabilities: { ...defaultCapabilities, vision: true, reasoning: true },
    pricing: { input: 2.5, output: 10 },
    deprecated: false,
    recommended: true,
  },
  {
    id: "gpt-4o-mini",
    name: "GPT-4o Mini",
    provider: "openai",
    tier: "standard",
    contextWindow: 128000,
    maxOutput: 16384,
    capabilities: { ...defaultCapabilities, vision: true },
    pricing: { input: 0.15, output: 0.6 },
    deprecated: false,
    recommended: false,
  },
  {
    id: "gpt-4-turbo",
    name: "GPT-4 Turbo",
    provider: "openai",
    tier: "advanced",
    contextWindow: 128000,
    maxOutput: 4096,
    capabilities: { ...defaultCapabilities, vision: true },
    pricing: { input: 10, output: 30 },
    deprecated: false,
    recommended: false,
  },
  {
    id: "gpt-4",
    name: "GPT-4",
    provider: "openai",
    tier: "advanced",
    contextWindow: 8192,
    maxOutput: 4096,
    capabilities: defaultCapabilities,
    pricing: { input: 30, output: 60 },
    deprecated: false,
    recommended: false,
  },
  {
    id: "gpt-3.5-turbo",
    name: "GPT-3.5 Turbo",
    provider: "openai",
    tier: "basic",
    contextWindow: 16385,
    maxOutput: 4096,
    capabilities: defaultCapabilities,
    pricing: { input: 0.5, output: 1.5 },
    deprecated: false,
    recommended: false,
  },
  {
    id: "o1",
    name: "o1 (Reasoning)",
    provider: "openai",
    tier: "flagship",
    contextWindow: 200000,
    maxOutput: 100000,
    capabilities: { ...defaultCapabilities, vision: true, reasoning: true },
    pricing: { input: 15, output: 60 },
    deprecated: false,
    recommended: false,
  },
  {
    id: "o1-mini",
    name: "o1 Mini (Reasoning)",
    provider: "openai",
    tier: "advanced",
    contextWindow: 128000,
    maxOutput: 65536,
    capabilities: { ...defaultCapabilities, reasoning: true },
    pricing: { input: 3, output: 12 },
    deprecated: false,
    recommended: false,
  },
  {
    id: "o3-mini",
    name: "o3 Mini (Reasoning)",
    provider: "openai",
    tier: "advanced",
    contextWindow: 200000,
    maxOutput: 100000,
    capabilities: { ...defaultCapabilities, reasoning: true },
    pricing: { input: 1.1, output: 4.4 },
    deprecated: false,
    recommended: false,
  },
];

/**
 * Anthropic Models
 */
const anthropicModels: ModelDefinition[] = [
  {
    id: "claude-sonnet-4-20250514",
    name: "Claude Sonnet 4",
    provider: "anthropic",
    tier: "flagship",
    contextWindow: 200000,
    maxOutput: 16000,
    capabilities: { ...defaultCapabilities, vision: true, reasoning: true, codeExecution: true },
    pricing: { input: 3, output: 15 },
    deprecated: false,
    recommended: true,
  },
  {
    id: "claude-opus-4-20250514",
    name: "Claude Opus 4",
    provider: "anthropic",
    tier: "flagship",
    contextWindow: 200000,
    maxOutput: 32000,
    capabilities: { ...defaultCapabilities, vision: true, reasoning: true, codeExecution: true },
    pricing: { input: 15, output: 75 },
    deprecated: false,
    recommended: false,
  },
  {
    id: "claude-3-5-sonnet-20241022",
    name: "Claude 3.5 Sonnet",
    provider: "anthropic",
    tier: "advanced",
    contextWindow: 200000,
    maxOutput: 8192,
    capabilities: { ...defaultCapabilities, vision: true },
    pricing: { input: 3, output: 15 },
    deprecated: false,
    recommended: false,
  },
  {
    id: "claude-3-5-haiku-20241022",
    name: "Claude 3.5 Haiku",
    provider: "anthropic",
    tier: "standard",
    contextWindow: 200000,
    maxOutput: 8192,
    capabilities: { ...defaultCapabilities, vision: true },
    pricing: { input: 0.8, output: 4 },
    deprecated: false,
    recommended: false,
  },
  {
    id: "claude-3-opus-20240229",
    name: "Claude 3 Opus",
    provider: "anthropic",
    tier: "flagship",
    contextWindow: 200000,
    maxOutput: 4096,
    capabilities: { ...defaultCapabilities, vision: true },
    pricing: { input: 15, output: 75 },
    deprecated: false,
    recommended: false,
  },
  {
    id: "claude-3-sonnet-20240229",
    name: "Claude 3 Sonnet",
    provider: "anthropic",
    tier: "advanced",
    contextWindow: 200000,
    maxOutput: 4096,
    capabilities: { ...defaultCapabilities, vision: true },
    pricing: { input: 3, output: 15 },
    deprecated: false,
    recommended: false,
  },
  {
    id: "claude-3-haiku-20240307",
    name: "Claude 3 Haiku",
    provider: "anthropic",
    tier: "basic",
    contextWindow: 200000,
    maxOutput: 4096,
    capabilities: { ...defaultCapabilities, vision: true },
    pricing: { input: 0.25, output: 1.25 },
    deprecated: false,
    recommended: false,
  },
];

/**
 * Google Models
 */
const googleModels: ModelDefinition[] = [
  {
    id: "gemini-2.0-flash",
    name: "Gemini 2.0 Flash",
    provider: "google",
    tier: "flagship",
    contextWindow: 1048576,
    maxOutput: 8192,
    capabilities: { ...defaultCapabilities, vision: true, reasoning: true, codeExecution: true },
    pricing: { input: 0.1, output: 0.4 },
    deprecated: false,
    recommended: true,
  },
  {
    id: "gemini-2.0-flash-lite",
    name: "Gemini 2.0 Flash Lite",
    provider: "google",
    tier: "standard",
    contextWindow: 1048576,
    maxOutput: 8192,
    capabilities: { ...defaultCapabilities, vision: true },
    pricing: { input: 0.075, output: 0.3 },
    deprecated: false,
    recommended: false,
  },
  {
    id: "gemini-2.5-pro-preview-05-06",
    name: "Gemini 2.5 Pro (Preview)",
    provider: "google",
    tier: "flagship",
    contextWindow: 1048576,
    maxOutput: 65536,
    capabilities: { ...defaultCapabilities, vision: true, reasoning: true, codeExecution: true },
    pricing: { input: 1.25, output: 10 },
    deprecated: false,
    recommended: false,
  },
  {
    id: "gemini-2.5-flash-preview-05-20",
    name: "Gemini 2.5 Flash (Preview)",
    provider: "google",
    tier: "advanced",
    contextWindow: 1048576,
    maxOutput: 65536,
    capabilities: { ...defaultCapabilities, vision: true, reasoning: true },
    pricing: { input: 0.15, output: 0.6 },
    deprecated: false,
    recommended: false,
  },
  {
    id: "gemini-1.5-pro",
    name: "Gemini 1.5 Pro",
    provider: "google",
    tier: "advanced",
    contextWindow: 2097152,
    maxOutput: 8192,
    capabilities: { ...defaultCapabilities, vision: true },
    pricing: { input: 1.25, output: 5 },
    deprecated: false,
    recommended: false,
  },
  {
    id: "gemini-1.5-flash",
    name: "Gemini 1.5 Flash",
    provider: "google",
    tier: "standard",
    contextWindow: 1048576,
    maxOutput: 8192,
    capabilities: { ...defaultCapabilities, vision: true },
    pricing: { input: 0.075, output: 0.3 },
    deprecated: false,
    recommended: false,
  },
];

/**
 * Antigravity Models (OpenAI-compatible API)
 */
const antigravityModels: ModelDefinition[] = [
  {
    id: "antigravity-claude-sonnet-4-20250514",
    name: "Antigravity Claude Sonnet 4",
    provider: "antigravity",
    tier: "flagship",
    contextWindow: 200000,
    maxOutput: 16000,
    capabilities: { ...defaultCapabilities, vision: true, reasoning: true },
    pricing: { input: 3, output: 15 },
    deprecated: false,
    recommended: true,
  },
  {
    id: "antigravity-claude-opus-4-20250514",
    name: "Antigravity Claude Opus 4",
    provider: "antigravity",
    tier: "flagship",
    contextWindow: 200000,
    maxOutput: 32000,
    capabilities: { ...defaultCapabilities, vision: true, reasoning: true },
    pricing: { input: 15, output: 75 },
    deprecated: false,
    recommended: false,
  },
  {
    id: "google/antigravity-claude-opus-4-5-thinking",
    name: "Antigravity Claude Opus 4.5 Thinking",
    provider: "antigravity",
    tier: "flagship",
    contextWindow: 200000,
    maxOutput: 32000,
    capabilities: { ...defaultCapabilities, vision: true, reasoning: true },
    pricing: { input: 15, output: 75 },
    deprecated: false,
    recommended: false,
  },
];

/**
 * All providers with their models
 */
export const MODEL_REGISTRY: ProviderModels[] = [
  {
    id: "openai",
    name: "OpenAI",
    envVar: "OPENAI_API_KEY",
    models: openaiModels,
  },
  {
    id: "anthropic",
    name: "Anthropic",
    envVar: "ANTHROPIC_API_KEY",
    models: anthropicModels,
  },
  {
    id: "google",
    name: "Google",
    envVar: "GOOGLE_API_KEY",
    models: googleModels,
  },
  {
    id: "antigravity",
    name: "Antigravity",
    envVar: "ANTIGRAVITY_API_KEY",
    baseUrl: "https://api.antigravity.dev/v1",
    models: antigravityModels,
  },
];

/**
 * Get all models across all providers
 */
export function getAllModels(): ModelDefinition[] {
  return MODEL_REGISTRY.flatMap((p) => p.models);
}

/**
 * Get models for a specific provider
 */
export function getModelsForProvider(provider: LLMProvider): ModelDefinition[] {
  const providerData = MODEL_REGISTRY.find((p) => p.id === provider);
  return providerData?.models ?? [];
}

/**
 * Get provider info
 */
export function getProvider(provider: LLMProvider): ProviderModels | undefined {
  return MODEL_REGISTRY.find((p) => p.id === provider);
}

/**
 * Get a specific model by ID
 */
export function getModel(modelId: string): ModelDefinition | undefined {
  return getAllModels().find((m) => m.id === modelId);
}

/**
 * Get recommended model for a provider
 */
export function getRecommendedModel(provider: LLMProvider): ModelDefinition | undefined {
  const models = getModelsForProvider(provider);
  return models.find((m) => m.recommended) ?? models[0];
}

/**
 * Get all available providers
 */
export function getAvailableProviders(): ProviderModels[] {
  return MODEL_REGISTRY;
}

/**
 * Check if a provider is configured (has API key in env)
 */
export function isProviderConfigured(provider: LLMProvider): boolean {
  const providerData = getProvider(provider);
  if (!providerData) return false;
  return !!process.env[providerData.envVar];
}

/**
 * Get all configured providers (have API key in env)
 */
export function getConfiguredProviders(): ProviderModels[] {
  return MODEL_REGISTRY.filter((p) => !!process.env[p.envVar]);
}

/**
 * Format model for display
 */
export function formatModelDisplay(model: ModelDefinition): string {
  const tierEmoji = {
    basic: "",
    standard: "",
    advanced: "",
    flagship: "",
  };

  const caps: string[] = [];
  if (model.capabilities.vision) caps.push("vision");
  if (model.capabilities.reasoning) caps.push("reasoning");
  if (model.capabilities.codeExecution) caps.push("code");

  const capsStr = caps.length > 0 ? ` [${caps.join(", ")}]` : "";
  const contextK = Math.round(model.contextWindow / 1000);
  const priceStr = `$${model.pricing.input}/$${model.pricing.output}`;

  return `${tierEmoji[model.tier]} ${model.name} (${contextK}K ctx, ${priceStr}/1M)${capsStr}${model.recommended ? " *" : ""}`;
}
