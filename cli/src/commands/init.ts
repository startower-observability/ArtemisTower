import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { defineCommand } from "citty";
import consola from "consola";

export default defineCommand({
  meta: {
    name: "init",
    description: "Initialize ArtemisTower configuration",
  },
  args: {
    dir: {
      type: "string",
      description: "Directory for ArtemisTower data",
      default: "~/.artemis",
    },
    force: {
      type: "boolean",
      description: "Overwrite existing configuration",
      default: false,
    },
  },
  async run({ args }) {
    consola.start("Initializing ArtemisTower...");

    // Expand ~ to home directory
    const dataDir = args.dir.startsWith("~") ? join(homedir(), args.dir.slice(1)) : args.dir;

    consola.info(`Data directory: ${dataDir}`);

    // Check if already initialized
    const configPath = join(dataDir, "config.json");
    if (existsSync(configPath) && !args.force) {
      consola.warn("ArtemisTower is already initialized.");
      consola.info("Use --force to reinitialize.");
      return;
    }

    try {
      // Create directory structure
      const dirs = [
        dataDir,
        join(dataDir, "vault"),
        join(dataDir, "sessions"),
        join(dataDir, "logs"),
        join(dataDir, "whatsapp"),
        join(dataDir, "plugins"),
      ];

      for (const dir of dirs) {
        if (!existsSync(dir)) {
          await mkdir(dir, { recursive: true });
          consola.success(`Created: ${dir}`);
        }
      }

      // Create default configuration
      const defaultConfig = {
        version: "0.1.0",
        dataDir,
        agents: [
          {
            id: "default",
            name: "Artemis",
            defaultModel: "gpt-4o",
            systemPrompt: null, // Use default
          },
        ],
        providers: [
          { id: "openai", enabled: true, profileId: null },
          { id: "anthropic", enabled: false, profileId: null },
          { id: "google", enabled: false, profileId: null },
        ],
        channels: [
          { id: "cli", enabled: true, settings: {} },
          { id: "whatsapp", enabled: false, settings: { sessionDir: join(dataDir, "whatsapp") } },
        ],
        security: {
          enableSandbox: true,
          enableGateway: true,
          rateLimitRequestsPerMinute: 30,
          contentScanThreshold: 0.8,
        },
      };

      await writeFile(configPath, JSON.stringify(defaultConfig, null, 2));
      consola.success(`Created: ${configPath}`);

      // Create .gitignore for the data directory
      const gitignorePath = join(dataDir, ".gitignore");
      const gitignoreContent = `# ArtemisTower data directory
# Never commit sensitive data

# Vault contains encrypted secrets
vault/

# Session data
sessions/

# WhatsApp credentials
whatsapp/

# Logs
logs/

# Environment files
.env*
`;
      await writeFile(gitignorePath, gitignoreContent);
      consola.success(`Created: ${gitignorePath}`);

      console.log();
      consola.success("ArtemisTower initialized successfully!");
      console.log();
      consola.box({
        title: "Next Steps",
        message: `1. Set your API key:
   export OPENAI_API_KEY=your-key

2. Start chatting:
   bun cli/src/index.ts chat

3. Or configure providers:
   bun cli/src/index.ts auth login --provider openai`,
      });
    } catch (error) {
      consola.error(
        `Failed to initialize: ${error instanceof Error ? error.message : "Unknown error"}`
      );
      process.exit(1);
    }
  },
});
