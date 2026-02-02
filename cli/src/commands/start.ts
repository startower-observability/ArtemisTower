import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import {
  type ChildSpec,
  type ProcessState,
  type Supervisor,
  createSupervisor,
} from "@artemis/core/supervision";
import type { NormalizedMessage } from "@artemis/core/types";
import { defineCommand } from "citty";
import consola from "consola";

// Service state
let orchestrator: Awaited<
  ReturnType<typeof import("@artemis/orchestrator").createOrchestrator>
> | null = null;
let supervisor: Supervisor | null = null;

// Get data directory
function getDataDir(): string {
  const envDir = process.env.ARTEMIS_DATA_DIR;
  if (envDir) return envDir;
  return join(homedir(), ".artemis");
}

// Check if initialized
function isInitialized(): boolean {
  const dataDir = getDataDir();
  return existsSync(join(dataDir, "config.json"));
}

// Format process state for display
function formatState(state: ProcessState): string {
  const stateColors: Record<ProcessState, string> = {
    starting: "\x1b[33m", // yellow
    running: "\x1b[32m", // green
    stopping: "\x1b[33m", // yellow
    stopped: "\x1b[90m", // gray
    crashed: "\x1b[31m", // red
    down: "\x1b[31m", // red
  };
  const reset = "\x1b[0m";
  return `${stateColors[state]}${state}${reset}`;
}

export default defineCommand({
  meta: {
    name: "start",
    description: "Start ArtemisTower services",
  },
  args: {
    channel: {
      type: "string",
      description: "Channel to start (discord, telegram, whatsapp, all)",
      default: "all",
    },
    daemon: {
      type: "boolean",
      description: "Run as daemon in background",
      default: false,
    },
    supervised: {
      type: "boolean",
      description: "Run bridges as supervised child processes (recommended for production)",
      default: true,
    },
  },
  async run({ args }) {
    // Check initialization
    if (!isInitialized()) {
      consola.error("ArtemisTower is not initialized. Run 'artemis init' first.");
      process.exit(1);
    }

    const dataDir = getDataDir();
    consola.start(
      `Starting ArtemisTower (channel: ${args.channel}, supervised: ${args.supervised})...`
    );

    try {
      // 1. Start Orchestrator (always in-process - core service)
      consola.info("Starting Orchestrator...");
      const { createOrchestrator } = await import("@artemis/orchestrator");

      orchestrator = await createOrchestrator({
        busSocketPath: join(dataDir, "bus.sock"),
        enableGateway: true,
        enableMemory: true,
        memoryDbPath: join(dataDir, "memory", "memory.db"),
        logLevel: "info",
      });

      await orchestrator.start();
      consola.success("Orchestrator started");

      // 2. Start Channel Bridges
      const channelsToStart =
        args.channel === "all" ? ["discord", "telegram", "whatsapp"] : [args.channel];

      if (args.supervised) {
        // Create supervisor for bridge processes
        supervisor = createSupervisor(
          {
            maxRestarts: 5,
            restartWindowMs: 60000,
            initialDelayMs: 1000,
            maxDelayMs: 30000,
            backoffMultiplier: 2,
            healthCheckIntervalMs: 30000,
            healthCheckTimeoutMs: 60000,
            strategy: "one-for-one",
          },
          {
            onStateChange: (id, state) => {
              consola.info(`[${id}] State: ${formatState(state)}`);
              // Forward supervisor states to orchestrator for health tracking
              if (orchestrator && supervisor) {
                orchestrator.setSupervisorStates(supervisor.getAllStates());
              }
            },
            onRestart: (id, attempt, delay) => {
              consola.warn(`[${id}] Restarting (attempt ${attempt}, delay ${delay}ms)`);
            },
            onCrashLoop: (id, restarts) => {
              consola.error(`[${id}] Crash loop detected after ${restarts} restarts - giving up`);
              // Report critical failure to orchestrator
              if (orchestrator) {
                orchestrator.reportComponentHealth({
                  name: id,
                  status: "down",
                  lastCheck: Date.now(),
                  error: `Crash loop after ${restarts} restarts`,
                });
              }
            },
            onHealthCheckFail: (id, elapsed) => {
              consola.warn(`[${id}] Health check failed (${elapsed}ms since last heartbeat)`);
              // Report degraded status
              if (orchestrator) {
                orchestrator.reportComponentHealth({
                  name: id,
                  status: "degraded",
                  lastCheck: Date.now(),
                  error: `No heartbeat for ${elapsed}ms`,
                });
              }
            },
          }
        );

        // Start bridges as supervised child processes
        for (const channel of channelsToStart) {
          await startSupervisedBridge(channel, dataDir);
        }
      } else {
        // Start bridges in-process (legacy mode for development)
        for (const channel of channelsToStart) {
          await startInProcessBridge(channel, dataDir);
        }
      }

      consola.success("ArtemisTower started successfully!");

      // Keep process running
      if (!args.daemon) {
        consola.info("Press Ctrl+C to stop...");

        // Handle graceful shutdown
        process.on("SIGINT", async () => {
          consola.info("\nShutting down...");
          await shutdown();
          process.exit(0);
        });

        process.on("SIGTERM", async () => {
          await shutdown();
          process.exit(0);
        });

        // Keep alive
        await new Promise(() => {
          /* intentionally blocking */
        });
      }
    } catch (error) {
      consola.error("Failed to start ArtemisTower:", error);
      await shutdown();
      process.exit(1);
    }
  },
});

/**
 * Start a bridge as a supervised child process.
 * The bridge runs in its own process with automatic restart on crash.
 */
async function startSupervisedBridge(channel: string, dataDir: string): Promise<void> {
  if (!supervisor) {
    consola.error("Supervisor not initialized");
    return;
  }

  const bridgeSpec = getBridgeSpec(channel, dataDir);
  if (!bridgeSpec) {
    return; // getBridgeSpec logs warnings
  }

  consola.info(`Starting ${channel} bridge (supervised)...`);
  await supervisor.start(bridgeSpec);
  consola.success(`${channel} bridge started (supervised)`);
}

/**
 * Get the child spec for a bridge process.
 */
function getBridgeSpec(channel: string, dataDir: string): ChildSpec | null {
  switch (channel) {
    case "discord": {
      const token = process.env.DISCORD_TOKEN;
      if (!token) {
        consola.warn("Discord: DISCORD_TOKEN not set, skipping...");
        return null;
      }

      return {
        id: "bridge-discord",
        command: ["bun", "run", "start"],
        cwd: join(process.cwd(), "bridges", "discord"),
        env: {
          DISCORD_TOKEN: token,
          ARTEMIS_DATA_DIR: dataDir,
          ARTEMIS_BUS_SOCKET: join(dataDir, "bus.sock"),
        },
        restart: "permanent",
      };
    }

    case "telegram": {
      const token = process.env.TELEGRAM_BOT_TOKEN;
      if (!token) {
        consola.warn("Telegram: TELEGRAM_BOT_TOKEN not set, skipping...");
        return null;
      }

      return {
        id: "bridge-telegram",
        command: ["bun", "run", "start"],
        cwd: join(process.cwd(), "bridges", "telegram"),
        env: {
          TELEGRAM_BOT_TOKEN: token,
          ARTEMIS_DATA_DIR: dataDir,
          ARTEMIS_BUS_SOCKET: join(dataDir, "bus.sock"),
        },
        restart: "permanent",
      };
    }

    case "whatsapp": {
      return {
        id: "bridge-whatsapp",
        command: ["bun", "run", "start"],
        cwd: join(process.cwd(), "bridges", "whatsapp"),
        env: {
          ARTEMIS_DATA_DIR: dataDir,
          ARTEMIS_BUS_SOCKET: join(dataDir, "bus.sock"),
        },
        restart: "permanent",
      };
    }

    default:
      consola.warn(`Unknown channel: ${channel}`);
      return null;
  }
}

/**
 * Start a bridge in-process (legacy mode for development).
 * All bridges run in the same process - simpler but less resilient.
 */
async function startInProcessBridge(channel: string, dataDir: string): Promise<void> {
  switch (channel) {
    case "discord": {
      const token = process.env.DISCORD_TOKEN;
      if (!token) {
        consola.warn("Discord: DISCORD_TOKEN not set, skipping...");
        return;
      }

      consola.info("Starting Discord bridge (in-process)...");
      const { createDiscordBridge } = await import("@artemis/bridge-discord");

      const bridge = createDiscordBridge({
        config: {
          token,
          respondToDMs: true,
          respondToMentions: true,
          respondToReplies: true,
          showTyping: true,
        },
        dataDir: join(dataDir, "discord"),
      });

      // Connect bridge to orchestrator
      bridge.onMessage(async (msg: NormalizedMessage) => {
        if (orchestrator) {
          const result = await orchestrator.processMessage(msg);
          if (result.success && result.response) {
            await bridge.sendResponse(result.response);
          }
        }
      });

      await bridge.start();
      consola.success("Discord bridge started (in-process)");
      break;
    }

    case "telegram": {
      const token = process.env.TELEGRAM_BOT_TOKEN;
      if (!token) {
        consola.warn("Telegram: TELEGRAM_BOT_TOKEN not set, skipping...");
        return;
      }

      consola.info("Starting Telegram bridge (in-process)...");
      const { createTelegramBridge } = await import("@artemis/bridge-telegram");

      const bridge = createTelegramBridge({
        config: {
          token,
          respondToPrivate: true,
          respondToGroups: true,
          respondToMentions: true,
          showTyping: true,
        },
        dataDir: join(dataDir, "telegram"),
      });

      // Connect bridge to orchestrator
      bridge.onMessage(async (msg: NormalizedMessage) => {
        if (orchestrator) {
          const result = await orchestrator.processMessage(msg);
          if (result.success && result.response) {
            await bridge.sendResponse(result.response);
          }
        }
      });

      await bridge.start();
      consola.success("Telegram bridge started (in-process)");
      break;
    }

    case "whatsapp": {
      consola.warn("WhatsApp bridge requires QR code scanning. Use 'artemis whatsapp' command.");
      break;
    }

    default:
      consola.warn(`Unknown channel: ${channel}`);
  }
}

async function shutdown(): Promise<void> {
  try {
    // Stop supervisor (stops all child processes)
    if (supervisor) {
      consola.info("Stopping supervised bridges...");
      await supervisor.stopAll(5000);
      supervisor = null;
    }

    // Stop orchestrator
    if (orchestrator) {
      consola.info("Stopping Orchestrator...");
      await orchestrator.stop();
      orchestrator = null;
    }

    consola.success("All services stopped");
  } catch (error) {
    consola.error("Error during shutdown:", error);
  }
}

// Export for use by stop command
export { shutdown };
