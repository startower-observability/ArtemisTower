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
    name: "discord",
    description: "Manage Discord bridge",
  },
  subCommands: {
    start: defineCommand({
      meta: {
        name: "start",
        description: "Start Discord bridge standalone",
      },
      async run() {
        const token = process.env.DISCORD_TOKEN;

        if (!token) {
          consola.error("DISCORD_TOKEN environment variable is not set");
          consola.info("Set it with: export DISCORD_TOKEN=your_bot_token");
          process.exit(1);
        }

        consola.start("Starting Discord bridge...");

        try {
          const { createDiscordBridge } = await import("@artemis/bridge-discord");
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
          const bridge = createDiscordBridge({
            config: {
              token,
              respondToDMs: true,
              respondToMentions: true,
              respondToReplies: true,
              showTyping: true,
              logLevel: "info",
            },
            dataDir: join(dataDir, "discord"),
          });

          // Connect to orchestrator
          bridge.onMessage(async (msg) => {
            const result = await orchestrator.processMessage(msg);
            if (result.success && result.response) {
              await bridge.sendResponse(result.response);
            }
          });

          bridge.onEvent((event) => {
            if (event.type === "ready") {
              const data = event.data as { botUsername?: string };
              consola.success(`Discord bot ready as @${data.botUsername}`);
            }
          });

          await bridge.start();

          consola.info("Discord bridge running. Press Ctrl+C to stop.");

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
          consola.error("Failed to start Discord bridge:", error);
          process.exit(1);
        }
      },
    }),

    status: defineCommand({
      meta: {
        name: "status",
        description: "Show Discord bridge status",
      },
      async run() {
        const token = process.env.DISCORD_TOKEN;

        console.log();
        consola.info("Discord Bridge Status");
        console.log("─".repeat(40));
        console.log();

        if (token) {
          console.log("  Token:      \x1b[32m● configured\x1b[0m");
          console.log(`  Token hint: ${token.slice(0, 10)}...${token.slice(-5)}`);
        } else {
          console.log("  Token:      \x1b[90m○ not configured\x1b[0m");
          console.log("  Set DISCORD_TOKEN environment variable");
        }
        console.log();
      },
    }),
  },
});
