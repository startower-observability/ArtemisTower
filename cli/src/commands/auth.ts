import { homedir } from "node:os";
import { join } from "node:path";
import * as readline from "node:readline";
import { type LLMProvider, createAuthService } from "@artemis/auth";
import { createVault } from "@artemis/vault";
import { defineCommand } from "citty";
import consola from "consola";
import open from "open";

const VALID_PROVIDERS = ["openai", "anthropic", "google", "antigravity"] as const;

async function getVaultAndAuth() {
  const dataDir = join(homedir(), ".artemis");
  const vault = await createVault({ dataDir });
  const auth = createAuthService({ vault });
  return { vault, auth };
}

async function promptForInput(message: string, hidden = false): Promise<string> {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });

  return new Promise((resolve) => {
    if (hidden && process.stdin.isTTY) {
      // For hidden input (API keys)
      process.stdout.write(message);
      let input = "";
      process.stdin.setRawMode(true);
      process.stdin.resume();
      process.stdin.on("data", (char) => {
        const c = char.toString();
        if (c === "\n" || c === "\r") {
          process.stdin.setRawMode(false);
          process.stdin.pause();
          console.log();
          rl.close();
          resolve(input);
        } else if (c === "\u0003") {
          // Ctrl+C
          process.exit(1);
        } else if (c === "\u007F" || c === "\b") {
          // Backspace
          if (input.length > 0) {
            input = input.slice(0, -1);
            process.stdout.write("\b \b");
          }
        } else {
          input += c;
          process.stdout.write("*");
        }
      });
    } else {
      rl.question(message, (answer) => {
        rl.close();
        resolve(answer);
      });
    }
  });
}

function validateProvider(provider: string): provider is LLMProvider {
  return VALID_PROVIDERS.includes(provider as LLMProvider);
}

function getProviderKeyEnvVar(provider: LLMProvider): string {
  switch (provider) {
    case "openai":
      return "OPENAI_API_KEY";
    case "anthropic":
      return "ANTHROPIC_API_KEY";
    case "google":
      return "GOOGLE_API_KEY";
    case "antigravity":
      return ""; // Uses OAuth
  }
}

function maskApiKey(key: string): string {
  if (key.length <= 8) return "****";
  return `${key.slice(0, 4)}...${key.slice(-4)}`;
}

export default defineCommand({
  meta: {
    name: "auth",
    description: "Manage authentication profiles",
  },
  subCommands: {
    login: defineCommand({
      meta: {
        name: "login",
        description: "Login to an LLM provider",
      },
      args: {
        provider: {
          type: "string",
          description: "Provider (openai, anthropic, google, antigravity)",
          required: true,
        },
        "set-default": {
          type: "boolean",
          description: "Set as default provider",
          default: false,
        },
        "api-key": {
          type: "string",
          description: "API key (or set via environment variable)",
          required: false,
        },
        remote: {
          type: "boolean",
          description: "Use manual OAuth flow (for SSH/remote environments)",
          default: false,
        },
      },
      async run({ args }) {
        const providerArg = String(args.provider ?? "").toLowerCase();

        if (!validateProvider(providerArg)) {
          consola.error(`Invalid provider: ${providerArg}`);
          consola.info(`Valid providers: ${VALID_PROVIDERS.join(", ")}`);
          process.exit(1);
        }

        try {
          const { auth } = await getVaultAndAuth();

          if (providerArg === "antigravity") {
            // OAuth flow for Antigravity
            consola.start("Starting Antigravity OAuth flow...");

            const profile = await auth.loginWithAntigravity({
              openUrl: async (url) => {
                await open(url);
              },
              prompt: async (message) => {
                return promptForInput(message);
              },
              log: (message) => consola.info(message),
              isRemote: Boolean(args.remote),
            });

            consola.success(`Logged in as ${profile.email ?? "user"}`);
            consola.info(`Profile ID: ${profile.id}`);
            consola.info(`Project ID: ${profile.projectId ?? "default"}`);

            if (args["set-default"]) {
              await auth.setDefaultProfile(profile.id);
              consola.info("Set as default profile.");
            }
          } else {
            // API key flow for OpenAI, Anthropic, Google
            let apiKey = typeof args["api-key"] === "string" ? args["api-key"] : undefined;

            // Check environment variable
            if (!apiKey) {
              const envVar = getProviderKeyEnvVar(providerArg);
              apiKey = process.env[envVar];
              if (apiKey) {
                consola.info(`Using API key from ${envVar}`);
              }
            }

            // Prompt for API key if not provided
            if (!apiKey) {
              const envVar = getProviderKeyEnvVar(providerArg);
              consola.info(`Enter your ${providerArg} API key (or set ${envVar}):`);
              apiKey = await promptForInput("API Key: ", true);
            }

            if (!apiKey || apiKey.trim() === "") {
              consola.error("API key is required.");
              process.exit(1);
            }

            consola.start(`Logging in to ${providerArg}...`);
            const profile = await auth.loginWithApiKey(providerArg, apiKey.trim());

            consola.success(`Successfully logged in to ${providerArg}!`);
            consola.info(`Profile ID: ${profile.id}`);
            consola.info(`API Key: ${maskApiKey(apiKey)}`);

            if (args["set-default"]) {
              await auth.setDefaultProfile(profile.id);
              consola.info("Set as default profile.");
            }
          }
        } catch (error) {
          consola.error(
            `Login failed: ${error instanceof Error ? error.message : "Unknown error"}`
          );
          process.exit(1);
        }
      },
    }),

    logout: defineCommand({
      meta: {
        name: "logout",
        description: "Logout from an LLM provider",
      },
      args: {
        provider: {
          type: "string",
          description: "Provider to logout from (or profile ID)",
          required: false,
        },
        all: {
          type: "boolean",
          description: "Logout from all providers",
          default: false,
        },
      },
      async run({ args }) {
        try {
          const { auth } = await getVaultAndAuth();
          const profiles = await auth.listProfiles();

          if (args.all) {
            // Logout from all providers
            if (profiles.length === 0) {
              consola.info("No profiles to logout from.");
              return;
            }

            consola.start(`Logging out from ${profiles.length} profile(s)...`);
            for (const profile of profiles) {
              await auth.logout(profile.id);
              consola.success(`Logged out: ${profile.id}`);
            }
            consola.success("All profiles removed.");
            return;
          }

          const providerArg = args.provider;
          if (!providerArg || typeof providerArg !== "string") {
            consola.error("Please specify a provider or use --all");
            consola.info("Usage: artemis auth logout <provider>");
            consola.info("       artemis auth logout --all");
            process.exit(1);
          }

          const provider = providerArg.toLowerCase();

          // Check if it's a profile ID
          const directProfile = profiles.find((p) => p.id === providerArg);
          if (directProfile) {
            consola.start(`Logging out from ${directProfile.id}...`);
            await auth.logout(directProfile.id);
            consola.success(`Successfully logged out from ${directProfile.id}!`);
            return;
          }

          // Find profiles for this provider
          if (!validateProvider(provider)) {
            consola.error(`Invalid provider: ${provider}`);
            consola.info(`Valid providers: ${VALID_PROVIDERS.join(", ")}`);
            process.exit(1);
          }

          const providerProfiles = await auth.getProfilesByProvider(provider);

          if (providerProfiles.length === 0) {
            consola.info(`No profiles found for ${provider}.`);
            return;
          }

          // Logout from all profiles for this provider
          consola.start(`Logging out from ${provider}...`);
          for (const profile of providerProfiles) {
            await auth.logout(profile.id);
            consola.success(`Removed: ${profile.id}`);
          }
          consola.success(`Successfully logged out from ${provider}!`);
        } catch (error) {
          consola.error(
            `Logout failed: ${error instanceof Error ? error.message : "Unknown error"}`
          );
          process.exit(1);
        }
      },
    }),

    list: defineCommand({
      meta: {
        name: "list",
        description: "List authentication profiles",
      },
      args: {
        json: {
          type: "boolean",
          description: "Output as JSON",
          default: false,
        },
      },
      async run({ args }) {
        try {
          const { auth, vault } = await getVaultAndAuth();
          const profiles = await auth.listProfiles();

          if (args.json) {
            // JSON output (hide sensitive data)
            const safeProfiles = profiles.map((p) => ({
              id: p.id,
              provider: p.provider,
              method: p.method,
              isDefault: p.isDefault,
              createdAt: new Date(p.createdAt).toISOString(),
              ...(p.method === "oauth" && { email: (p as { email?: string }).email }),
            }));
            console.log(JSON.stringify(safeProfiles, null, 2));
            return;
          }

          console.log();
          consola.info("Authentication Profiles:");
          console.log("─".repeat(60));

          if (profiles.length === 0) {
            console.log();
            consola.info("  (No profiles configured)");
            console.log();
            consola.info("Run `artemis auth login --provider <name>` to add a profile.");
            console.log();
            return;
          }

          // Group by provider
          const byProvider = new Map<string, typeof profiles>();
          for (const profile of profiles) {
            const list = byProvider.get(profile.provider) ?? [];
            list.push(profile);
            byProvider.set(profile.provider, list);
          }

          for (const [provider, providerProfiles] of byProvider) {
            console.log();
            consola.info(`  ${provider.toUpperCase()}`);

            for (const profile of providerProfiles) {
              const defaultMark = profile.isDefault ? " (default)" : "";
              const date = new Date(profile.createdAt).toLocaleDateString();

              if (profile.method === "oauth") {
                const oauthProfile = profile as { email?: string };
                const email = oauthProfile.email ?? "unknown";
                console.log(`    - ${profile.id}${defaultMark}`);
                console.log(`      Email: ${email}`);
                console.log(`      Created: ${date}`);
              } else {
                console.log(`    - ${profile.id}${defaultMark}`);
                console.log("      Method: API Key");
                console.log(`      Created: ${date}`);
              }
            }
          }

          console.log();
          consola.info(`Backend: ${vault.getBackendType()}`);
          console.log();
        } catch (error) {
          consola.error(
            `Failed to list profiles: ${error instanceof Error ? error.message : "Unknown error"}`
          );
          process.exit(1);
        }
      },
    }),

    "set-default": defineCommand({
      meta: {
        name: "set-default",
        description: "Set a profile as default for its provider",
      },
      args: {
        profile: {
          type: "positional",
          description: "Profile ID to set as default",
          required: true,
        },
      },
      async run({ args }) {
        try {
          const { auth } = await getVaultAndAuth();
          const profileArg = String(args.profile ?? "");
          const profile = await auth.getProfile(profileArg);

          if (!profile) {
            consola.error(`Profile not found: ${profileArg}`);

            const profiles = await auth.listProfiles();
            if (profiles.length > 0) {
              consola.info("Available profiles:");
              for (const p of profiles) {
                consola.info(`  - ${p.id}`);
              }
            }
            process.exit(1);
          }

          await auth.setDefaultProfile(profileArg);
          consola.success(`Set ${profileArg} as default for ${profile.provider}.`);
        } catch (error) {
          consola.error(`Failed: ${error instanceof Error ? error.message : "Unknown error"}`);
          process.exit(1);
        }
      },
    }),

    status: defineCommand({
      meta: {
        name: "status",
        description: "Check authentication status for a provider",
      },
      args: {
        provider: {
          type: "positional",
          description: "Provider to check",
          required: true,
        },
      },
      async run({ args }) {
        const providerArg = String(args.provider ?? "").toLowerCase();

        if (!validateProvider(providerArg)) {
          consola.error(`Invalid provider: ${providerArg}`);
          consola.info(`Valid providers: ${VALID_PROVIDERS.join(", ")}`);
          process.exit(1);
        }

        try {
          const { auth } = await getVaultAndAuth();
          const profile = await auth.getDefaultProfile(providerArg);

          if (!profile) {
            consola.warn(`Not logged in to ${providerArg}.`);
            consola.info(`Run: artemis auth login --provider ${providerArg}`);
            return;
          }

          const isExpired = await auth.isTokenExpired(profile.id);

          console.log();
          consola.info(`${providerArg.toUpperCase()} Status:`);
          console.log("-".repeat(40));
          console.log(`  Profile: ${profile.id}`);
          console.log(`  Method:  ${profile.method}`);

          if (profile.method === "oauth") {
            const oauthProfile = profile as { email?: string };
            console.log(`  Email:   ${oauthProfile.email ?? "unknown"}`);
          }

          if (isExpired) {
            consola.warn("  Status:  Token expired (will refresh on next use)");
          } else {
            consola.success("  Status:  Active");
          }
          console.log();
        } catch (error) {
          consola.error(`Failed: ${error instanceof Error ? error.message : "Unknown error"}`);
          process.exit(1);
        }
      },
    }),
  },
});
