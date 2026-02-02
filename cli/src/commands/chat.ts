/**
 * CLI Chat Command
 *
 * Interactive chat interface for conversing with the Artemis agent.
 */

import { randomUUID } from "node:crypto";
import * as readline from "node:readline";
import { type AgentEvent, type AgentOptions, createAgent } from "@artemis/agent";
import {
  type LLMProvider,
  type ModelDefinition,
  getConfiguredProviders,
  getDefaultModel,
  getModel,
  getModelsListString,
  getProvider,
  parseModelString,
} from "@artemis/core";
import { defineCommand } from "citty";
import consola from "consola";

// Current model state (mutable during session)
interface ChatState {
  provider: LLMProvider;
  model: string;
  modelInfo: ModelDefinition | undefined;
  temperature: number;
  maxTokens: number;
  apiKey: string;
}

export default defineCommand({
  meta: {
    name: "chat",
    description: "Start an interactive chat session with Artemis",
  },
  args: {
    model: {
      type: "string",
      description: "Model to use (e.g., gpt-4o, claude-3-5-sonnet, gemini-2.0-flash)",
    },
    provider: {
      type: "string",
      description: "LLM provider (openai, anthropic, google, antigravity)",
    },
    system: {
      type: "string",
      description: "Custom system prompt",
    },
    temperature: {
      type: "string",
      description: "Temperature (0.0 - 2.0)",
      default: "0.7",
    },
    "max-tokens": {
      type: "string",
      description: "Maximum tokens in response",
      default: "4096",
    },
    orchestrator: {
      type: "string",
      description: "Orchestrator URL (e.g., http://localhost:3000) - uses full security pipeline",
    },
  },
  async run({ args }) {
    const temperature = Number.parseFloat(args.temperature);
    const maxTokens = Number.parseInt(args["max-tokens"], 10);

    // Determine initial model
    let state: ChatState;

    if (args.model && args.provider) {
      // Explicit model and provider
      const provider = args.provider as LLMProvider;
      const providerInfo = getProvider(provider);
      const envKey = providerInfo?.envVar ?? "";
      const apiKey = process.env[envKey] ?? "";

      if (!apiKey) {
        consola.error(`Missing ${envKey} environment variable for ${provider}`);
        consola.info(`Set it with: export ${envKey}=your-api-key`);
        process.exit(1);
      }

      state = {
        provider,
        model: args.model,
        modelInfo: getModel(args.model),
        temperature,
        maxTokens,
        apiKey,
      };
    } else if (args.model) {
      // Try to parse model string (e.g., "openai/gpt-4o" or just "gpt-4o")
      const parsed = parseModelString(args.model);
      if (parsed) {
        const providerInfo = getProvider(parsed.provider);
        const envKey = providerInfo?.envVar ?? "";
        const apiKey = process.env[envKey] ?? "";

        if (!apiKey) {
          consola.error(`Missing ${envKey} for ${parsed.provider}`);
          process.exit(1);
        }

        state = {
          provider: parsed.provider,
          model: parsed.model,
          modelInfo: parsed.modelInfo,
          temperature,
          maxTokens,
          apiKey,
        };
      } else {
        consola.error(`Unknown model: ${args.model}`);
        consola.info("Run 'artemis models list' to see available models.");
        process.exit(1);
      }
    } else {
      // Auto-detect from configured providers
      const defaultModel = getDefaultModel();
      if (!defaultModel) {
        consola.error("No models available. Configure at least one provider.");
        consola.info("Example: export OPENAI_API_KEY=your-key");
        process.exit(1);
      }

      const providerInfo = getProvider(defaultModel.provider);
      const envKey = providerInfo?.envVar ?? "";
      const apiKey = process.env[envKey] ?? "";

      state = {
        provider: defaultModel.provider,
        model: defaultModel.model,
        modelInfo: defaultModel.modelInfo,
        temperature,
        maxTokens,
        apiKey,
      };
    }

    // Default system prompt
    const systemPrompt =
      args.system ??
      `You are Artemis, a helpful, intelligent, and security-conscious AI assistant.
You provide accurate, concise, and helpful responses.
You think step by step when solving complex problems.
Current date: ${new Date().toISOString().split("T")[0]}`;

    // Create agent options factory (recreate agent on model change)
    function createAgentOptions(): AgentOptions {
      return {
        config: {
          id: "cli-agent",
          name: "Artemis",
          sessionId: randomUUID(),
          systemPrompt,
          llm: {
            provider: state.provider,
            model: state.model,
            apiKey: state.apiKey,
            maxTokens: state.maxTokens,
            temperature: state.temperature,
          },
        },
      };
    }

    // Create initial agent (only if not using orchestrator)
    let agent = args.orchestrator ? null : createAgent(createAgentOptions());

    // Orchestrator session ID for stateful conversations
    let orchestratorSessionId: string | undefined;

    consola.info("Starting Artemis Chat...");
    if (args.orchestrator) {
      consola.info(`Mode: Orchestrator (${args.orchestrator})`);
    } else {
      consola.info(`Provider: ${state.provider}, Model: ${state.model}`);
      consola.info(`Temperature: ${state.temperature}, Max Tokens: ${state.maxTokens}`);
    }
    consola.info(`Temperature: ${state.temperature}, Max Tokens: ${state.maxTokens}`);
    consola.info("─".repeat(50));
    consola.info('Type your message and press Enter. Type "exit" or "quit" to end.');
    consola.info('Type "/help" for available commands.');
    consola.info("─".repeat(50));
    console.log();

    // Conversation history
    const history: Array<{ role: "user" | "assistant"; content: string }> = [];

    // Create readline interface
    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout,
    });

    // Switch model function (only in direct mode)
    function switchModel(modelStr: string): boolean {
      if (args.orchestrator) {
        consola.warn("Model switching not available in orchestrator mode");
        return false;
      }

      const parsed = parseModelString(modelStr);
      if (!parsed) {
        consola.error(`Unknown model: ${modelStr}`);
        return false;
      }

      const providerInfo = getProvider(parsed.provider);
      const envKey = providerInfo?.envVar ?? "";
      const apiKey = process.env[envKey] ?? "";

      if (!apiKey) {
        consola.error(`Provider ${parsed.provider} not configured. Missing ${envKey}`);
        return false;
      }

      // Update state
      state.provider = parsed.provider;
      state.model = parsed.model;
      state.modelInfo = parsed.modelInfo;
      state.apiKey = apiKey;

      // Recreate agent with new model
      agent = createAgent(createAgentOptions());

      consola.success(`Switched to ${parsed.modelInfo.name} (${parsed.provider}/${parsed.model})`);
      return true;
    }

    function prompt(): void {
      rl.question("\x1b[36mYou:\x1b[0m ", async (input) => {
        const trimmed = input.trim();

        if (!trimmed) {
          prompt();
          return;
        }

        // Handle commands
        if (trimmed.toLowerCase() === "exit" || trimmed.toLowerCase() === "quit") {
          consola.info("Goodbye!");
          rl.close();
          process.exit(0);
        }

        if (trimmed === "/clear") {
          history.length = 0;
          consola.success("Conversation cleared.");
          prompt();
          return;
        }

        if (trimmed === "/help") {
          console.log();
          consola.info("Commands:");
          consola.info("  /clear            - Clear conversation history");
          consola.info("  /history          - Show conversation history");
          consola.info("  /tokens           - Show estimated token usage");
          consola.info("  /model            - Show current model info");
          consola.info("  /model <name>     - Switch to a different model");
          consola.info("  /models           - List all available models");
          consola.info("  /providers        - List configured providers");
          consola.info("  exit/quit         - Exit chat");
          console.log();
          prompt();
          return;
        }

        if (trimmed === "/history") {
          console.log();
          consola.info(`Conversation history (${history.length} messages):`);
          for (const msg of history) {
            const role = msg.role === "user" ? "\x1b[36mYou\x1b[0m" : "\x1b[32mArtemis\x1b[0m";
            const content =
              msg.content.length > 100 ? `${msg.content.substring(0, 100)}...` : msg.content;
            console.log(`  ${role}: ${content}`);
          }
          console.log();
          prompt();
          return;
        }

        if (trimmed === "/model") {
          console.log();
          consola.info(`Current model: ${state.provider}/${state.model}`);
          if (state.modelInfo) {
            console.log(`  Name:     ${state.modelInfo.name}`);
            console.log(`  Tier:     ${state.modelInfo.tier}`);
            console.log(`  Context:  ${(state.modelInfo.contextWindow / 1000).toFixed(0)}K tokens`);
            const caps: string[] = [];
            if (state.modelInfo.capabilities.vision) caps.push("vision");
            if (state.modelInfo.capabilities.reasoning) caps.push("reasoning");
            if (caps.length > 0) console.log(`  Caps:     ${caps.join(", ")}`);
          }
          console.log();
          prompt();
          return;
        }

        if (trimmed.startsWith("/model ")) {
          const modelArg = trimmed.slice(7).trim();
          if (modelArg) {
            switchModel(modelArg);
          } else {
            consola.error("Usage: /model <model-name>");
            consola.info("Example: /model gpt-4o or /model anthropic/claude-3-5-sonnet");
          }
          console.log();
          prompt();
          return;
        }

        if (trimmed === "/models") {
          console.log(getModelsListString({ onlyConfigured: true }));
          console.log();
          prompt();
          return;
        }

        if (trimmed === "/providers") {
          const configured = getConfiguredProviders();
          console.log();
          if (configured.length > 0) {
            consola.info("Configured providers:");
            for (const p of configured) {
              console.log(`  - ${p.name} (${p.models.length} models)`);
            }
          } else {
            consola.warn("No providers configured. Set API keys first.");
          }
          console.log();
          prompt();
          return;
        }

        if (trimmed === "/tokens") {
          const totalChars = history.reduce((sum, m) => sum + m.content.length, 0);
          const estimatedTokens = Math.ceil(totalChars / 4);
          consola.info(`Estimated tokens in history: ~${estimatedTokens}`);
          prompt();
          return;
        }

        // Unknown command
        if (trimmed.startsWith("/")) {
          consola.warn(`Unknown command: ${trimmed}`);
          consola.info("Type /help for available commands.");
          prompt();
          return;
        }

        // Add user message to history
        history.push({ role: "user", content: trimmed });

        try {
          console.log();
          process.stdout.write("\x1b[32mArtemis:\x1b[0m ");

          let responseText: string;
          let success: boolean;
          let errorMsg: string | undefined;

          if (args.orchestrator) {
            // Use orchestrator HTTP endpoint
            const response = await fetch(`${args.orchestrator}/message`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                message: trimmed,
                sessionId: orchestratorSessionId,
                channel: "cli",
                userId: "cli-user",
              }),
            });

            const result = (await response.json()) as {
              success: boolean;
              response?: string;
              sessionId?: string;
              error?: string;
            };

            success = result.success;
            responseText = result.response ?? "";
            errorMsg = result.error;

            // Store session ID for subsequent messages
            if (result.sessionId) {
              orchestratorSessionId = result.sessionId;
            }
          } else {
            // Direct agent invocation
            if (!agent) {
              throw new Error("Agent not initialized");
            }
            const result = await agent.run({
              message: trimmed,
              onEvent: (_event: AgentEvent) => {
                // Handle streaming output if available in future
              },
            });
            success = result.success;
            responseText = result.response;
            errorMsg = result.error;
          }

          if (success) {
            console.log(responseText);
            history.push({ role: "assistant", content: responseText });
          } else {
            console.log();
            consola.error(`Error: ${errorMsg ?? "Unknown error"}`);
          }
        } catch (error) {
          console.log();
          consola.error(`Error: ${error instanceof Error ? error.message : "Unknown error"}`);
        }

        console.log();
        prompt();
      });
    }

    // Start the prompt loop
    prompt();
  },
});
