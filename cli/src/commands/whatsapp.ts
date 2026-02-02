import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import type { NormalizedMessage } from "@artemis/core";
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
    name: "whatsapp",
    description: "Manage WhatsApp bridge",
  },
  subCommands: {
    start: defineCommand({
      meta: {
        name: "start",
        description: "Start WhatsApp bridge (will show QR code)",
      },
      args: {
        printQR: {
          type: "boolean",
          description: "Print QR code in terminal",
          default: true,
        },
      },
      async run({ args }) {
        consola.start("Starting WhatsApp bridge...");

        try {
          const { createWhatsAppBridge } = await import("@artemis/bridge-whatsapp");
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
          const bridge = await createWhatsAppBridge({
            whatsapp: {
              sessionDir: join(dataDir, "whatsapp"),
              sessionId: "artemis-wa",
              printQRInTerminal: args.printQR === true,
              ignoreOwnMessages: true,
              ignoreGroups: false,
              logLevel: "info",
            },
            onMessage: async (msg: NormalizedMessage) => {
              const result = await orchestrator.processMessage(msg);
              if (result.success && result.response) {
                // Send response back via client
                const client = bridge.getClient();
                await client.sendText(
                  msg.session.channelUserId,
                  result.response.content.text ?? ""
                );
              }
            },
          });

          // Handle events
          bridge.onEvent((event) => {
            if (event.type === "qr_received") {
              consola.info("Scan the QR code with WhatsApp to connect");
            }
            if (event.type === "connection_update") {
              const data = event.data as { state?: string } | undefined;
              if (data?.state === "connected") {
                consola.success("WhatsApp connected successfully!");
              }
            }
          });

          await bridge.start();

          consola.info("WhatsApp bridge running. Press Ctrl+C to stop.");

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
          consola.error("Failed to start WhatsApp bridge:", error);
          process.exit(1);
        }
      },
    }),

    logout: defineCommand({
      meta: {
        name: "logout",
        description: "Logout from WhatsApp (delete session)",
      },
      async run() {
        const dataDir = getDataDir();
        const sessionDir = join(dataDir, "whatsapp");

        if (!existsSync(sessionDir)) {
          consola.info("No WhatsApp session found");
          return;
        }

        consola.start("Logging out from WhatsApp...");

        try {
          const { rm } = await import("node:fs/promises");
          await rm(sessionDir, { recursive: true, force: true });
          consola.success("WhatsApp session deleted");
          consola.info("You will need to scan a new QR code to reconnect");
        } catch (error) {
          consola.error("Failed to delete session:", error);
          process.exit(1);
        }
      },
    }),

    status: defineCommand({
      meta: {
        name: "status",
        description: "Show WhatsApp bridge status",
      },
      async run() {
        const dataDir = getDataDir();
        const sessionDir = join(dataDir, "whatsapp");
        const hasSession = existsSync(sessionDir);

        console.log();
        consola.info("WhatsApp Bridge Status");
        console.log("─".repeat(40));
        console.log();

        if (hasSession) {
          console.log("  Session:    \x1b[32m● found\x1b[0m");
          console.log(`  Location:   ${sessionDir}`);
        } else {
          console.log("  Session:    \x1b[90m○ not found\x1b[0m");
          console.log("  Run 'artemis whatsapp start' to connect");
        }
        console.log();
      },
    }),
  },
});
