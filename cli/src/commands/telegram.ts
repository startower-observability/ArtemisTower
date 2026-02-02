import { homedir } from "node:os";
import { join } from "node:path";
import { defineCommand } from "citty";
import consola from "consola";

// Get data directory
function getDataDir(): string {
  const envDir = process.env.ARTEMIS_DATA_DIR;
  if (envDir) return envDir;
  return join(homedir(), ".artemis");
}

export default defineCommand({
  meta: {
    name: "telegram",
    description: "Manage Telegram bridge",
  },
  subCommands: {
    start: defineCommand({
      meta: {
        name: "start",
        description: "Start Telegram bridge standalone",
      },
      async run() {
        const token = process.env.TELEGRAM_BOT_TOKEN;

        if (!token) {
          consola.error("TELEGRAM_BOT_TOKEN environment variable is not set");
          consola.info("Get a token from @BotFather on Telegram");
          consola.info("Set it with: export TELEGRAM_BOT_TOKEN=your_bot_token");
          process.exit(1);
        }

        consola.start("Starting Telegram bridge...");

        try {
          const { createTelegramBridge } = await import("@artemis/bridge-telegram");
          const { createOrchestrator } = await import("@artemis/orchestrator");

          const dataDir = getDataDir();

          // Create minimal orchestrator
          const orchestrator = await createOrchestrator({
            enableGateway: true,
            enableMemory: true,
            memoryDbPath: join(dataDir, "memory", "memory.db"),
            logLevel: "info",
          });

          await orchestrator.start();

          // Create and start bridge
          const bridge = createTelegramBridge({
            config: {
              token,
              respondToPrivate: true,
              respondToGroups: true,
              respondToMentions: true,
              showTyping: true,
              logLevel: "info",
            },
            dataDir: join(dataDir, "telegram"),
          });

          // Connect to orchestrator
          bridge.onMessage(async (msg) => {
            const result = await orchestrator.processMessage(msg);
            if (result.success && result.response) {
              await bridge.sendResponse(result.response);
            }
          });

          bridge.onEvent((event) => {
            if (event.type === "polling_started") {
              const status = bridge.getStatus();
              consola.success(`Telegram bot ready as @${status.botUsername}`);
            }
          });

          await bridge.start();

          consola.info("Telegram bridge running. Press Ctrl+C to stop.");

          // Handle shutdown
          const shutdown = async () => {
            consola.info("\nShutting down...");
            await bridge.stop();
            await orchestrator.stop();
            process.exit(0);
          };

          process.on("SIGINT", shutdown);
          process.on("SIGTERM", shutdown);

          // Keep alive
          await new Promise(() => {
            /* intentionally blocking */
          });
        } catch (error) {
          consola.error("Failed to start Telegram bridge:", error);
          process.exit(1);
        }
      },
    }),

    status: defineCommand({
      meta: {
        name: "status",
        description: "Show Telegram bridge status",
      },
      async run() {
        const token = process.env.TELEGRAM_BOT_TOKEN;

        console.log();
        consola.info("Telegram Bridge Status");
        console.log("─".repeat(40));
        console.log();

        if (token) {
          console.log("  Token:      \x1b[32m● configured\x1b[0m");
          console.log(`  Token hint: ${token.slice(0, 10)}...${token.slice(-5)}`);
        } else {
          console.log("  Token:      \x1b[90m○ not configured\x1b[0m");
          console.log("  Get a token from @BotFather on Telegram");
          console.log("  Set TELEGRAM_BOT_TOKEN environment variable");
        }
        console.log();
      },
    }),
  },
});
