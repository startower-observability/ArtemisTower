import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { defineCommand } from "citty";
import consola from "consola";

const DEFAULT_DATA_DIR = join(homedir(), ".artemis");
const CONFIG_FILE = "config.json";

interface ArtemisConfig {
  version: string;
  dataDir: string;
  agents: Array<{
    id: string;
    name: string;
    defaultModel: string;
    systemPrompt: string | null;
  }>;
  providers: Array<{
    id: string;
    enabled: boolean;
    profileId: string | null;
  }>;
  channels: Array<{
    id: string;
    enabled: boolean;
    settings: Record<string, unknown>;
  }>;
  security: {
    enableSandbox: boolean;
    enableGateway: boolean;
    rateLimitRequestsPerMinute: number;
    contentScanThreshold: number;
  };
  [key: string]: unknown;
}

const DEFAULT_CONFIG: ArtemisConfig = {
  version: "0.1.0",
  dataDir: DEFAULT_DATA_DIR,
  agents: [
    {
      id: "default",
      name: "Artemis",
      defaultModel: "gpt-4o",
      systemPrompt: null,
    },
  ],
  providers: [
    { id: "openai", enabled: true, profileId: null },
    { id: "anthropic", enabled: false, profileId: null },
    { id: "google", enabled: false, profileId: null },
  ],
  channels: [
    { id: "cli", enabled: true, settings: {} },
    { id: "whatsapp", enabled: false, settings: {} },
  ],
  security: {
    enableSandbox: true,
    enableGateway: true,
    rateLimitRequestsPerMinute: 30,
    contentScanThreshold: 0.8,
  },
};

async function loadConfig(): Promise<ArtemisConfig> {
  const configPath = join(DEFAULT_DATA_DIR, CONFIG_FILE);

  if (!existsSync(configPath)) {
    return DEFAULT_CONFIG;
  }

  try {
    const content = await readFile(configPath, "utf-8");
    return JSON.parse(content) as ArtemisConfig;
  } catch {
    consola.warn("Failed to parse config, using defaults.");
    return DEFAULT_CONFIG;
  }
}

async function saveConfig(config: ArtemisConfig): Promise<void> {
  const configPath = join(DEFAULT_DATA_DIR, CONFIG_FILE);

  // Ensure directory exists
  if (!existsSync(DEFAULT_DATA_DIR)) {
    await mkdir(DEFAULT_DATA_DIR, { recursive: true });
  }

  await writeFile(configPath, JSON.stringify(config, null, 2));
}

/**
 * Get a nested value from an object using dot notation
 */
function getNestedValue(obj: Record<string, unknown>, path: string): unknown {
  const parts = path.split(".");
  let current: unknown = obj;

  for (const part of parts) {
    if (current === null || current === undefined) {
      return undefined;
    }
    if (typeof current !== "object") {
      return undefined;
    }
    current = (current as Record<string, unknown>)[part];
  }

  return current;
}

/**
 * Set a nested value in an object using dot notation
 */
function setNestedValue(obj: Record<string, unknown>, path: string, value: unknown): void {
  const parts = path.split(".");
  let current: Record<string, unknown> = obj;

  for (let i = 0; i < parts.length - 1; i++) {
    const part = parts[i];
    if (part === undefined) continue;
    if (!(part in current) || typeof current[part] !== "object" || current[part] === null) {
      current[part] = {};
    }
    current = current[part] as Record<string, unknown>;
  }

  const lastPart = parts[parts.length - 1];
  if (lastPart !== undefined) {
    current[lastPart] = value;
  }
}

/**
 * Parse a string value to appropriate type
 */
function parseValue(value: string): unknown {
  // Boolean
  if (value.toLowerCase() === "true") return true;
  if (value.toLowerCase() === "false") return false;

  // Null
  if (value.toLowerCase() === "null") return null;

  // Number
  const num = Number(value);
  if (!Number.isNaN(num) && value.trim() !== "") return num;

  // JSON object or array
  if (
    (value.startsWith("{") && value.endsWith("}")) ||
    (value.startsWith("[") && value.endsWith("]"))
  ) {
    try {
      return JSON.parse(value);
    } catch {
      // Not valid JSON, treat as string
    }
  }

  // String
  return value;
}

/**
 * Format a value for display
 */
function formatValue(value: unknown): string {
  if (value === null) return "null";
  if (value === undefined) return "undefined";
  if (typeof value === "object") return JSON.stringify(value, null, 2);
  return String(value);
}

export default defineCommand({
  meta: {
    name: "config",
    description: "Manage ArtemisTower configuration",
  },
  subCommands: {
    get: defineCommand({
      meta: {
        name: "get",
        description: "Get a configuration value",
      },
      args: {
        key: {
          type: "positional",
          description: "Configuration key (dot notation, e.g., security.enableSandbox)",
          required: true,
        },
      },
      async run({ args }) {
        try {
          const config = await loadConfig();
          const key = String(args.key ?? "");
          const value = getNestedValue(config as Record<string, unknown>, key);

          if (value === undefined) {
            consola.warn(`Configuration key not found: ${key}`);
            console.log();
            consola.info("Available top-level keys:");
            for (const k of Object.keys(config)) {
              consola.info(`  - ${k}`);
            }
            process.exit(1);
          }

          console.log(formatValue(value));
        } catch (error) {
          consola.error(
            `Failed to get config: ${error instanceof Error ? error.message : "Unknown error"}`
          );
          process.exit(1);
        }
      },
    }),

    set: defineCommand({
      meta: {
        name: "set",
        description: "Set a configuration value",
      },
      args: {
        key: {
          type: "positional",
          description: "Configuration key (dot notation)",
          required: true,
        },
        value: {
          type: "positional",
          description: "Value to set",
          required: true,
        },
      },
      async run({ args }) {
        try {
          const config = await loadConfig();
          const key = String(args.key ?? "");
          const rawValue = String(args.value ?? "");
          const parsedValue = parseValue(rawValue);

          // Check if key exists (warn if creating new key)
          const existingValue = getNestedValue(config as Record<string, unknown>, key);
          if (existingValue === undefined) {
            consola.warn(`Creating new configuration key: ${key}`);
          }

          setNestedValue(config as Record<string, unknown>, key, parsedValue);
          await saveConfig(config);

          consola.success(`Set ${key} = ${formatValue(parsedValue)}`);
        } catch (error) {
          consola.error(
            `Failed to set config: ${error instanceof Error ? error.message : "Unknown error"}`
          );
          process.exit(1);
        }
      },
    }),

    show: defineCommand({
      meta: {
        name: "show",
        description: "Show all configuration",
      },
      args: {
        json: {
          type: "boolean",
          description: "Output as JSON",
          default: false,
        },
        section: {
          type: "string",
          description: "Show only a specific section (agents, providers, channels, security)",
          required: false,
        },
      },
      async run({ args }) {
        try {
          const config = await loadConfig();

          // Filter to specific section if requested
          const sectionArg = args.section;
          if (sectionArg && typeof sectionArg === "string") {
            const section = getNestedValue(config as Record<string, unknown>, sectionArg);
            if (section === undefined) {
              consola.error(`Section not found: ${sectionArg}`);
              consola.info("Available sections: agents, providers, channels, security");
              process.exit(1);
            }

            if (args.json) {
              console.log(JSON.stringify(section, null, 2));
            } else {
              console.log();
              consola.info(`${sectionArg}:`);
              console.log(formatValue(section));
            }
            return;
          }

          if (args.json) {
            console.log(JSON.stringify(config, null, 2));
          } else {
            const configPath = join(DEFAULT_DATA_DIR, CONFIG_FILE);
            const exists = existsSync(configPath);

            console.log();
            consola.info("ArtemisTower Configuration");
            console.log("-".repeat(50));
            console.log();

            console.log(`  Version:    ${config.version}`);
            console.log(`  Data Dir:   ${config.dataDir}`);
            console.log(`  Config:     ${exists ? configPath : "(using defaults)"}`);
            console.log();

            // Agents
            consola.info("  Agents:");
            for (const agent of config.agents) {
              console.log(`    - ${agent.name} (${agent.id})`);
              console.log(`      Model: ${agent.defaultModel}`);
            }
            console.log();

            // Providers
            consola.info("  Providers:");
            for (const provider of config.providers) {
              const status = provider.enabled ? "enabled" : "disabled";
              const profile = provider.profileId ? ` [${provider.profileId}]` : "";
              console.log(`    - ${provider.id}: ${status}${profile}`);
            }
            console.log();

            // Channels
            consola.info("  Channels:");
            for (const channel of config.channels) {
              const status = channel.enabled ? "enabled" : "disabled";
              console.log(`    - ${channel.id}: ${status}`);
            }
            console.log();

            // Security
            consola.info("  Security:");
            console.log(
              `    Sandbox:     ${config.security.enableSandbox ? "enabled" : "disabled"}`
            );
            console.log(
              `    Gateway:     ${config.security.enableGateway ? "enabled" : "disabled"}`
            );
            console.log(`    Rate Limit:  ${config.security.rateLimitRequestsPerMinute} req/min`);
            console.log(`    Scan Level:  ${config.security.contentScanThreshold}`);
            console.log();
          }
        } catch (error) {
          consola.error(
            `Failed to show config: ${error instanceof Error ? error.message : "Unknown error"}`
          );
          process.exit(1);
        }
      },
    }),

    reset: defineCommand({
      meta: {
        name: "reset",
        description: "Reset configuration to defaults",
      },
      args: {
        force: {
          type: "boolean",
          description: "Skip confirmation",
          default: false,
        },
      },
      async run({ args }) {
        const configPath = join(DEFAULT_DATA_DIR, CONFIG_FILE);

        if (!existsSync(configPath)) {
          consola.info("No configuration file exists.");
          return;
        }

        if (!args.force) {
          consola.warn("This will reset all configuration to defaults.");
          consola.info("Run with --force to confirm.");
          return;
        }

        try {
          await saveConfig(DEFAULT_CONFIG);
          consola.success("Configuration reset to defaults.");
        } catch (error) {
          consola.error(
            `Failed to reset config: ${error instanceof Error ? error.message : "Unknown error"}`
          );
          process.exit(1);
        }
      },
    }),

    path: defineCommand({
      meta: {
        name: "path",
        description: "Show configuration file path",
      },
      async run() {
        const configPath = join(DEFAULT_DATA_DIR, CONFIG_FILE);
        console.log(configPath);
      },
    }),

    edit: defineCommand({
      meta: {
        name: "edit",
        description: "Open configuration in default editor",
      },
      async run() {
        const configPath = join(DEFAULT_DATA_DIR, CONFIG_FILE);

        // Create default config if doesn't exist
        if (!existsSync(configPath)) {
          await saveConfig(DEFAULT_CONFIG);
          consola.info("Created default configuration.");
        }

        const editor = process.env.EDITOR || process.env.VISUAL || "notepad";

        try {
          const { spawn } = await import("node:child_process");
          const child = spawn(editor, [configPath], {
            stdio: "inherit",
            shell: true,
          });

          child.on("error", (err) => {
            consola.error(`Failed to open editor: ${err.message}`);
            consola.info(`Config file: ${configPath}`);
          });

          child.on("exit", (code) => {
            if (code === 0) {
              consola.success("Configuration saved.");
            }
          });
        } catch (error) {
          consola.error(
            `Failed to open editor: ${error instanceof Error ? error.message : "Unknown error"}`
          );
          consola.info(`Config file: ${configPath}`);
        }
      },
    }),
  },
});
