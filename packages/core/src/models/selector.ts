/**
 * Interactive Model Selector
 *
 * Provides utilities for selecting models interactively or programmatically.
 * Can be used in CLI or integrated into chat commands.
 */

import type { LLMProvider } from "../types/index.js";
import {
  type ModelDefinition,
  type ProviderModels,
  getAllModels,
  getConfiguredProviders,
  getModel,
  getModelsForProvider,
  getProvider,
  getRecommendedModel,
} from "./index.js";

/** Model selection result */
export interface ModelSelection {
  provider: LLMProvider;
  model: string;
  modelInfo: ModelDefinition;
}

/** Model selector options */
export interface ModelSelectorOptions {
  /** Only show models from configured providers (with API keys) */
  onlyConfigured?: boolean | undefined;
  /** Filter by provider */
  filterProvider?: LLMProvider | undefined;
  /** Filter by capability */
  filterCapability?: keyof ModelDefinition["capabilities"] | undefined;
  /** Filter by tier */
  filterTier?: ModelDefinition["tier"] | undefined;
  /** Show deprecated models */
  showDeprecated?: boolean | undefined;
  /** Include pricing info in display */
  showPricing?: boolean | undefined;
}

/** Grouped models by provider */
export interface GroupedModels {
  provider: ProviderModels;
  models: ModelDefinition[];
  configured: boolean;
}

/**
 * Get models grouped by provider with filtering
 */
export function getGroupedModels(options: ModelSelectorOptions = {}): GroupedModels[] {
  const {
    onlyConfigured = false,
    filterProvider,
    filterCapability,
    filterTier,
    showDeprecated = false,
  } = options;

  // Get providers
  let providers = onlyConfigured ? getConfiguredProviders() : [];
  if (!onlyConfigured) {
    // Get all providers
    const allModels = getAllModels();
    const providerIds = [...new Set(allModels.map((m) => m.provider))];
    providers = providerIds
      .map((id) => getProvider(id))
      .filter((p): p is ProviderModels => p !== undefined);
  }

  // Filter by specific provider if requested
  if (filterProvider) {
    providers = providers.filter((p) => p.id === filterProvider);
  }

  return providers.map((provider) => {
    let models = getModelsForProvider(provider.id);

    // Apply filters
    if (!showDeprecated) {
      models = models.filter((m) => !m.deprecated);
    }

    if (filterCapability) {
      models = models.filter((m) => m.capabilities[filterCapability]);
    }

    if (filterTier) {
      models = models.filter((m) => m.tier === filterTier);
    }

    return {
      provider,
      models,
      configured: !!process.env[provider.envVar],
    };
  });
}

/**
 * Format model for selection display
 */
export function formatModelForSelection(
  model: ModelDefinition,
  options: { showPricing?: boolean; index?: number } = {}
): string {
  const { showPricing = true, index } = options;

  const tierIcons: Record<ModelDefinition["tier"], string> = {
    basic: "[B]",
    standard: "[S]",
    advanced: "[A]",
    flagship: "[F]",
  };

  const caps: string[] = [];
  if (model.capabilities.vision) caps.push("V");
  if (model.capabilities.reasoning) caps.push("R");
  if (model.capabilities.codeExecution) caps.push("C");

  const capsStr = caps.length > 0 ? ` (${caps.join("")})` : "";
  const contextK = Math.round(model.contextWindow / 1000);
  const recommended = model.recommended ? " *" : "";

  let display = `${tierIcons[model.tier]} ${model.name}${capsStr} - ${contextK}K ctx${recommended}`;

  if (showPricing) {
    display += ` [$${model.pricing.input}/$${model.pricing.output}]`;
  }

  if (index !== undefined) {
    display = `${(index + 1).toString().padStart(2, " ")}. ${display}`;
  }

  return display;
}

/**
 * Build choices for interactive selector
 */
export interface ModelChoice {
  value: string;
  label: string;
  hint?: string | undefined;
  provider: LLMProvider;
  model: ModelDefinition;
  disabled?: boolean | undefined;
}

export function buildModelChoices(options: ModelSelectorOptions = {}): ModelChoice[] {
  const groups = getGroupedModels(options);
  const choices: ModelChoice[] = [];

  for (const group of groups) {
    // Add provider header as disabled option
    choices.push({
      value: `__provider_${group.provider.id}`,
      label: `--- ${group.provider.name} ${group.configured ? "(configured)" : "(not configured)"} ---`,
      provider: group.provider.id,
      model: null as unknown as ModelDefinition,
      disabled: true,
    });

    // Add models
    for (const model of group.models) {
      choices.push({
        value: model.id,
        label: formatModelForSelection(model, { showPricing: options.showPricing ?? true }),
        hint: model.recommended ? "Recommended" : undefined,
        provider: model.provider,
        model,
        disabled: !group.configured && options.onlyConfigured,
      });
    }
  }

  return choices;
}

/**
 * Parse a model string (e.g., "openai/gpt-4o" or just "gpt-4o")
 */
export function parseModelString(input: string): ModelSelection | null {
  let provider: LLMProvider | undefined;
  let modelId: string;

  // Check if format is "provider/model"
  if (input.includes("/")) {
    const parts = input.split("/");
    provider = parts[0] as LLMProvider;
    modelId = parts.slice(1).join("/"); // Handle model IDs with slashes
  } else {
    modelId = input;
  }

  // Try to find the model
  const model = getModel(modelId);

  if (model) {
    return {
      provider: provider ?? model.provider,
      model: model.id,
      modelInfo: model,
    };
  }

  // If not found by exact ID, try fuzzy match
  const allModels = getAllModels();
  const lowerInput = modelId.toLowerCase();

  // Try matching by name
  const byName = allModels.find((m) => m.name.toLowerCase().includes(lowerInput));
  if (byName) {
    return {
      provider: provider ?? byName.provider,
      model: byName.id,
      modelInfo: byName,
    };
  }

  // Try matching by partial ID
  const byPartialId = allModels.find((m) => m.id.toLowerCase().includes(lowerInput));
  if (byPartialId) {
    return {
      provider: provider ?? byPartialId.provider,
      model: byPartialId.id,
      modelInfo: byPartialId,
    };
  }

  return null;
}

/**
 * Get available models as a formatted string for display
 */
export function getModelsListString(options: ModelSelectorOptions = {}): string {
  const groups = getGroupedModels(options);
  const lines: string[] = [];

  for (const group of groups) {
    const status = group.configured ? "(configured)" : "(not configured)";
    lines.push(`\n${group.provider.name} ${status}`);
    lines.push("─".repeat(40));

    for (let i = 0; i < group.models.length; i++) {
      const model = group.models[i];
      if (!model) continue;
      lines.push(formatModelForSelection(model, { showPricing: true, index: i }));
    }
  }

  lines.push("\nLegend: [B]=Basic [S]=Standard [A]=Advanced [F]=Flagship");
  lines.push("Caps: V=Vision R=Reasoning C=Code | * = Recommended");
  lines.push("Pricing: [input/output] per 1M tokens");

  return lines.join("\n");
}

/**
 * Validate if a model selection is valid and usable
 */
export function validateModelSelection(selection: ModelSelection): {
  valid: boolean;
  error?: string;
  warning?: string;
} {
  const provider = getProvider(selection.provider);

  if (!provider) {
    return { valid: false, error: `Unknown provider: ${selection.provider}` };
  }

  const model = getModel(selection.model);

  if (!model) {
    return { valid: false, error: `Unknown model: ${selection.model}` };
  }

  if (model.provider !== selection.provider) {
    return {
      valid: false,
      error: `Model "${model.name}" belongs to ${model.provider}, not ${selection.provider}`,
    };
  }

  // Check if provider is configured
  const apiKey = process.env[provider.envVar];
  if (!apiKey) {
    return {
      valid: false,
      error: `Provider ${provider.name} is not configured. Set ${provider.envVar} environment variable.`,
    };
  }

  // Check for deprecation warning
  if (model.deprecated) {
    return {
      valid: true,
      warning: `Model "${model.name}" is deprecated and may be removed soon.`,
    };
  }

  return { valid: true };
}

/**
 * Get quick model suggestions based on context
 */
export function getModelSuggestions(context: {
  needsVision?: boolean;
  needsReasoning?: boolean;
  needsLargeContext?: boolean;
  preferCheap?: boolean;
}): ModelDefinition[] {
  let models = getAllModels().filter((m) => !m.deprecated);

  // Only from configured providers
  const configuredProviders = getConfiguredProviders().map((p) => p.id);
  models = models.filter((m) => configuredProviders.includes(m.provider));

  if (context.needsVision) {
    models = models.filter((m) => m.capabilities.vision);
  }

  if (context.needsReasoning) {
    models = models.filter((m) => m.capabilities.reasoning);
  }

  if (context.needsLargeContext) {
    models = models.filter((m) => m.contextWindow >= 100000);
  }

  if (context.preferCheap) {
    models.sort((a, b) => a.pricing.input - b.pricing.input);
  } else {
    // Sort by tier (flagship first), then by recommended
    const tierOrder = { flagship: 0, advanced: 1, standard: 2, basic: 3 };
    models.sort((a, b) => {
      if (a.recommended && !b.recommended) return -1;
      if (!a.recommended && b.recommended) return 1;
      return tierOrder[a.tier] - tierOrder[b.tier];
    });
  }

  return models.slice(0, 5);
}

/**
 * Create a model ref string (provider/model format)
 */
export function createModelRef(provider: LLMProvider, modelId: string): string {
  return `${provider}/${modelId}`;
}

/**
 * Get the default model for a provider
 */
export function getDefaultModel(provider?: LLMProvider): ModelSelection | null {
  // If provider specified, get recommended for that provider
  if (provider) {
    const model = getRecommendedModel(provider);
    if (model) {
      return {
        provider: model.provider,
        model: model.id,
        modelInfo: model,
      };
    }
    return null;
  }

  // Otherwise, get first recommended model from configured providers
  const configured = getConfiguredProviders();
  for (const p of configured) {
    const model = getRecommendedModel(p.id);
    if (model) {
      return {
        provider: model.provider,
        model: model.id,
        modelInfo: model,
      };
    }
  }

  return null;
}
