/**
 * CLI Models Command
 *
 * List, select, and manage LLM models.
 */

import * as readline from "node:readline";
import {
  type LLMProvider,
  type ModelChoice,
  type ModelDefinition,
  buildModelChoices,
  getConfiguredProviders,
  getDefaultModel,
  getGroupedModels,
  getModelSuggestions,
  getModelsListString,
  parseModelString,
  validateModelSelection,
} from "@artemis/core";
import { defineCommand } from "citty";
import consola from "consola";

// Simple arrow-key selector for interactive picking
async function interactiveSelect(
  choices: ModelChoice[],
  title: string
): Promise<ModelChoice | null> {
  // Filter out disabled items for navigation, but keep them for display
  const selectableChoices = choices.filter((c) => !c.disabled);

  if (selectableChoices.length === 0) {
    consola.error("No models available for selection.");
    return null;
  }

  return new Promise((resolve) => {
    let selectedIndex = 0;

    // Find first recommended model
    const recommendedIdx = selectableChoices.findIndex((c) => c.hint === "Recommended");
    if (recommendedIdx >= 0) {
      selectedIndex = recommendedIdx;
    }

    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout,
    });

    // Enable raw mode for arrow key detection
    if (process.stdin.isTTY) {
      process.stdin.setRawMode(true);
    }
    readline.emitKeypressEvents(process.stdin);

    function render(): void {
      // Clear screen and move cursor to top
      console.clear();
      console.log(`\x1b[1m${title}\x1b[0m\n`);
      console.log("Use arrow keys to navigate, Enter to select, Esc to cancel\n");

      let displayIndex = 0;
      for (const choice of choices) {
        if (choice.disabled) {
          // Provider header
          console.log(`\x1b[90m${choice.label}\x1b[0m`);
        } else {
          const isSelected = selectableChoices[selectedIndex] === choice;
          const prefix = isSelected ? "\x1b[36m> " : "  ";
          const suffix = isSelected ? "\x1b[0m" : "";
          const hint = choice.hint ? ` \x1b[33m(${choice.hint})\x1b[0m` : "";
          console.log(`${prefix}${choice.label}${hint}${suffix}`);
          displayIndex++;
        }
      }

      console.log("\n\x1b[90mPress 'q' or Esc to cancel\x1b[0m");
    }

    function cleanup(): void {
      if (process.stdin.isTTY) {
        process.stdin.setRawMode(false);
      }
      rl.close();
    }

    render();

    process.stdin.on("keypress", (_str, key) => {
      if (!key) return;

      if (key.name === "up" || key.name === "k") {
        selectedIndex = Math.max(0, selectedIndex - 1);
        render();
      } else if (key.name === "down" || key.name === "j") {
        selectedIndex = Math.min(selectableChoices.length - 1, selectedIndex + 1);
        render();
      } else if (key.name === "return") {
        cleanup();
        console.clear();
        resolve(selectableChoices[selectedIndex] ?? null);
      } else if (key.name === "escape" || key.name === "q") {
        cleanup();
        console.clear();
        resolve(null);
      } else if (key.ctrl && key.name === "c") {
        cleanup();
        process.exit(0);
      }
    });
  });
}

// List subcommand
const listCommand = defineCommand({
  meta: {
    name: "list",
    description: "List all available models",
  },
  args: {
    provider: {
      type: "string",
      description: "Filter by provider (openai, anthropic, google, antigravity)",
    },
    configured: {
      type: "boolean",
      description: "Only show models from configured providers",
      default: false,
    },
    vision: {
      type: "boolean",
      description: "Only show models with vision capability",
      default: false,
    },
    reasoning: {
      type: "boolean",
      description: "Only show models with reasoning capability",
      default: false,
    },
    tier: {
      type: "string",
      description: "Filter by tier (basic, standard, advanced, flagship)",
    },
    json: {
      type: "boolean",
      description: "Output as JSON",
      default: false,
    },
  },
  run({ args }) {
    const options: Parameters<typeof getGroupedModels>[0] = {
      onlyConfigured: args.configured,
      showPricing: true,
    };

    if (args.provider) {
      options.filterProvider = args.provider as LLMProvider;
    }

    if (args.vision) {
      options.filterCapability = "vision";
    } else if (args.reasoning) {
      options.filterCapability = "reasoning";
    }

    if (args.tier) {
      options.filterTier = args.tier as ModelDefinition["tier"];
    }

    if (args.json) {
      const groups = getGroupedModels(options);
      console.log(JSON.stringify(groups, null, 2));
      return;
    }

    console.log(getModelsListString(options));

    // Show configured providers
    const configured = getConfiguredProviders();
    if (configured.length > 0) {
      console.log(`\nConfigured providers: ${configured.map((p) => p.name).join(", ")}`);
    } else {
      console.log("\n\x1b[33mNo providers configured. Set API keys to use models.\x1b[0m");
      console.log("Example: export OPENAI_API_KEY=your-key");
    }
  },
});

// Pick subcommand (interactive)
const pickCommand = defineCommand({
  meta: {
    name: "pick",
    description: "Interactively select a model",
  },
  args: {
    provider: {
      type: "string",
      description: "Filter by provider",
    },
    "configured-only": {
      type: "boolean",
      description: "Only show models from configured providers",
      default: true,
    },
  },
  async run({ args }) {
    const options = {
      onlyConfigured: args["configured-only"],
      filterProvider: args.provider as LLMProvider | undefined,
      showPricing: true,
    };

    const choices = buildModelChoices(options);

    if (choices.filter((c) => !c.disabled).length === 0) {
      consola.error("No models available.");
      if (args["configured-only"]) {
        consola.info("Try running without --configured-only or set up API keys first.");
      }
      return;
    }

    const selected = await interactiveSelect(choices, "Select a Model");

    if (!selected) {
      consola.info("Selection cancelled.");
      return;
    }

    const validation = validateModelSelection({
      provider: selected.provider,
      model: selected.model.id,
      modelInfo: selected.model,
    });

    if (!validation.valid) {
      consola.error(validation.error);
      return;
    }

    if (validation.warning) {
      consola.warn(validation.warning);
    }

    consola.success(`Selected: ${selected.model.name} (${selected.provider}/${selected.model.id})`);
    console.log("\nTo use this model in chat:");
    console.log(`  artemis chat --provider ${selected.provider} --model ${selected.model.id}`);
  },
});

// Info subcommand
const infoCommand = defineCommand({
  meta: {
    name: "info",
    description: "Show detailed information about a model",
  },
  args: {
    model: {
      type: "positional",
      description: "Model ID or name (e.g., gpt-4o, claude-3-5-sonnet)",
      required: true,
    },
  },
  run({ args }) {
    const selection = parseModelString(args.model);

    if (!selection) {
      consola.error(`Model not found: ${args.model}`);
      consola.info("Run 'artemis models list' to see available models.");
      return;
    }

    const model = selection.modelInfo;

    console.log(`\n\x1b[1m${model.name}\x1b[0m`);
    console.log("─".repeat(50));
    console.log(`  ID:            ${model.id}`);
    console.log(`  Provider:      ${model.provider}`);
    console.log(`  Tier:          ${model.tier}`);
    console.log(`  Context:       ${(model.contextWindow / 1000).toFixed(0)}K tokens`);
    console.log(`  Max Output:    ${(model.maxOutput / 1000).toFixed(0)}K tokens`);
    console.log(`  Recommended:   ${model.recommended ? "Yes" : "No"}`);
    console.log(`  Deprecated:    ${model.deprecated ? "Yes" : "No"}`);

    console.log("\n  Capabilities:");
    console.log(`    Vision:        ${model.capabilities.vision ? "Yes" : "No"}`);
    console.log(`    Function Call: ${model.capabilities.functionCalling ? "Yes" : "No"}`);
    console.log(`    Streaming:     ${model.capabilities.streaming ? "Yes" : "No"}`);
    console.log(`    JSON Mode:     ${model.capabilities.json ? "Yes" : "No"}`);
    console.log(`    Reasoning:     ${model.capabilities.reasoning ? "Yes" : "No"}`);
    console.log(`    Code Exec:     ${model.capabilities.codeExecution ? "Yes" : "No"}`);

    console.log("\n  Pricing (per 1M tokens):");
    console.log(`    Input:         $${model.pricing.input}`);
    console.log(`    Output:        $${model.pricing.output}`);

    // Check if configured
    const validation = validateModelSelection(selection);
    console.log("\n  Status:");
    if (validation.valid) {
      console.log("    \x1b[32mReady to use\x1b[0m");
    } else {
      console.log(`    \x1b[31m${validation.error}\x1b[0m`);
    }
  },
});

// Suggest subcommand
const suggestCommand = defineCommand({
  meta: {
    name: "suggest",
    description: "Get model suggestions based on requirements",
  },
  args: {
    vision: {
      type: "boolean",
      description: "Need vision/image understanding",
      default: false,
    },
    reasoning: {
      type: "boolean",
      description: "Need advanced reasoning",
      default: false,
    },
    "large-context": {
      type: "boolean",
      description: "Need large context window (100K+)",
      default: false,
    },
    cheap: {
      type: "boolean",
      description: "Prefer cheaper models",
      default: false,
    },
  },
  run({ args }) {
    const suggestions = getModelSuggestions({
      needsVision: args.vision,
      needsReasoning: args.reasoning,
      needsLargeContext: args["large-context"],
      preferCheap: args.cheap,
    });

    if (suggestions.length === 0) {
      consola.warn("No models match your criteria.");
      consola.info("Make sure you have at least one provider configured.");
      return;
    }

    console.log("\n\x1b[1mRecommended Models:\x1b[0m\n");

    for (let i = 0; i < suggestions.length; i++) {
      const model = suggestions[i];
      if (!model) continue;
      const prefix = i === 0 ? "\x1b[32m★\x1b[0m " : "  ";
      const caps: string[] = [];
      if (model.capabilities.vision) caps.push("vision");
      if (model.capabilities.reasoning) caps.push("reasoning");

      console.log(
        `${prefix}${model.name} (${model.provider}) - $${model.pricing.input}/$${model.pricing.output}`
      );
      if (caps.length > 0) {
        console.log(`    Capabilities: ${caps.join(", ")}`);
      }
    }

    console.log("\n\x1b[90mPricing shown per 1M tokens (input/output)\x1b[0m");
  },
});

// Default subcommand
const defaultCommand = defineCommand({
  meta: {
    name: "default",
    description: "Show or set the default model",
  },
  args: {
    provider: {
      type: "string",
      description: "Get default for specific provider",
    },
  },
  run({ args }) {
    const defaultModel = getDefaultModel(args.provider as LLMProvider | undefined);

    if (!defaultModel) {
      if (args.provider) {
        consola.error(`No default model found for provider: ${args.provider}`);
      } else {
        consola.error("No default model available. Configure at least one provider.");
      }
      return;
    }

    console.log(`\nDefault Model: \x1b[1m${defaultModel.modelInfo.name}\x1b[0m`);
    console.log(`  Provider: ${defaultModel.provider}`);
    console.log(`  Model ID: ${defaultModel.model}`);
    console.log(`\nUse with: artemis chat --model ${defaultModel.model}`);
  },
});

// Main models command
export default defineCommand({
  meta: {
    name: "models",
    description: "Manage and select LLM models",
  },
  subCommands: {
    list: listCommand,
    pick: pickCommand,
    info: infoCommand,
    suggest: suggestCommand,
    default: defaultCommand,
  },
});
