import { existsSync, readFileSync } from "node:fs";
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

// PID file for tracking running instance
function getPidFile(): string {
  return join(getDataDir(), "artemis.pid");
}

// Check if process is running
function isProcessRunning(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

// Bridge status type
interface BridgeConfig {
  configured: boolean;
  envVar: string;
}

interface BridgeStatusMap {
  discord: BridgeConfig;
  telegram: BridgeConfig;
  whatsapp: BridgeConfig;
}

// Check environment variables for bridge configuration
function getBridgeStatus(): BridgeStatusMap {
  return {
    discord: {
      configured: !!process.env.DISCORD_TOKEN,
      envVar: "DISCORD_TOKEN",
    },
    telegram: {
      configured: !!process.env.TELEGRAM_BOT_TOKEN,
      envVar: "TELEGRAM_BOT_TOKEN",
    },
    whatsapp: {
      configured: existsSync(join(getDataDir(), "whatsapp", "session")),
      envVar: "N/A (uses QR code)",
    },
  };
}

// Check auth profiles
function getAuthStatus(): { profiles: string[]; defaultProvider: string | null } {
  const dataDir = getDataDir();
  const authDir = join(dataDir, "auth");

  const profiles: string[] = [];
  let defaultProvider: string | null = null;

  // Check for API key files
  const providers = ["openai", "anthropic", "google"];
  for (const provider of providers) {
    const keyFile = join(authDir, `${provider}.key`);
    if (existsSync(keyFile)) {
      profiles.push(provider);
      if (!defaultProvider) defaultProvider = provider;
    }
  }

  // Also check environment variables
  if (process.env.OPENAI_API_KEY && !profiles.includes("openai")) {
    profiles.push("openai (env)");
    if (!defaultProvider) defaultProvider = "openai";
  }
  if (process.env.ANTHROPIC_API_KEY && !profiles.includes("anthropic")) {
    profiles.push("anthropic (env)");
    if (!defaultProvider) defaultProvider = "anthropic";
  }
  if (process.env.GOOGLE_API_KEY && !profiles.includes("google")) {
    profiles.push("google (env)");
    if (!defaultProvider) defaultProvider = "google";
  }

  return { profiles, defaultProvider };
}

export default defineCommand({
  meta: {
    name: "status",
    description: "Show ArtemisTower status",
  },
  args: {
    json: {
      type: "boolean",
      description: "Output as JSON",
      default: false,
    },
  },
  async run({ args }) {
    const dataDir = getDataDir();
    const pidFile = getPidFile();
    const initialized = existsSync(join(dataDir, "config.json"));

    // Check if running
    let running = false;
    let pid: number | null = null;

    if (existsSync(pidFile)) {
      try {
        pid = Number.parseInt(readFileSync(pidFile, "utf-8").trim(), 10);
        running = isProcessRunning(pid);
      } catch {
        // Invalid PID file
      }
    }

    // Get bridge status
    const bridges = getBridgeStatus();

    // Get auth status
    const auth = getAuthStatus();

    // Build status object
    const status = {
      initialized,
      running,
      pid: running ? pid : null,
      dataDir,
      services: {
        orchestrator: running ? "running" : "stopped",
        gateway: running ? "running" : "stopped",
        agent: running ? "running" : "stopped",
      },
      bridges: {
        discord: {
          status: bridges.discord.configured
            ? running
              ? "ready"
              : "configured"
            : "not configured",
          configured: bridges.discord.configured,
          envVar: bridges.discord.envVar,
        },
        telegram: {
          status: bridges.telegram.configured
            ? running
              ? "ready"
              : "configured"
            : "not configured",
          configured: bridges.telegram.configured,
          envVar: bridges.telegram.envVar,
        },
        whatsapp: {
          status: bridges.whatsapp.configured ? "session found" : "not configured",
          configured: bridges.whatsapp.configured,
          envVar: bridges.whatsapp.envVar,
        },
      },
      auth: {
        providers: auth.profiles,
        defaultProvider: auth.defaultProvider,
      },
      environment: {
        nodeVersion: process.version,
        platform: process.platform,
        arch: process.arch,
      },
    };

    if (args.json) {
      console.log(JSON.stringify(status, null, 2));
      return;
    }

    // Pretty print
    console.log();
    consola.info("ArtemisTower Status");
    console.log("─".repeat(50));
    console.log();

    // Basic info
    console.log(`  Initialized:  ${status.initialized ? "Yes" : "No"}`);
    console.log(`  Running:      ${status.running ? `Yes (PID: ${status.pid})` : "No"}`);
    console.log(`  Data Dir:     ${status.dataDir}`);
    console.log();

    // Services
    console.log("  Services:");
    console.log(`    Orchestrator: ${formatStatus(status.services.orchestrator)}`);
    console.log(`    Gateway:      ${formatStatus(status.services.gateway)}`);
    console.log(`    Agent:        ${formatStatus(status.services.agent)}`);
    console.log();

    // Bridges
    console.log("  Bridges:");
    console.log(`    Discord:   ${formatBridgeStatus(status.bridges.discord)}`);
    console.log(`    Telegram:  ${formatBridgeStatus(status.bridges.telegram)}`);
    console.log(`    WhatsApp:  ${formatBridgeStatus(status.bridges.whatsapp)}`);
    console.log();

    // Auth
    console.log("  LLM Providers:");
    if (status.auth.providers.length > 0) {
      for (const provider of status.auth.providers) {
        const isDefault = provider.replace(" (env)", "") === status.auth.defaultProvider;
        console.log(`    - ${provider}${isDefault ? " (default)" : ""}`);
      }
    } else {
      console.log("    No providers configured");
      console.log("    Set OPENAI_API_KEY, ANTHROPIC_API_KEY, or GOOGLE_API_KEY");
    }
    console.log();

    // Environment
    console.log("  Environment:");
    console.log(`    Node:     ${status.environment.nodeVersion}`);
    console.log(`    Platform: ${status.environment.platform}`);
    console.log(`    Arch:     ${status.environment.arch}`);
    console.log();
  },
});

function formatStatus(status: string): string {
  if (status === "running") return "\x1b[32m● running\x1b[0m";
  if (status === "stopped") return "\x1b[90m○ stopped\x1b[0m";
  return status;
}

function formatBridgeStatus(bridge: { status: string; configured: boolean }): string {
  if (bridge.status === "ready") return "\x1b[32m● ready\x1b[0m";
  if (bridge.status === "configured") return "\x1b[33m◐ configured\x1b[0m";
  if (bridge.status === "session found") return "\x1b[33m◐ session found\x1b[0m";
  return "\x1b[90m○ not configured\x1b[0m";
}
