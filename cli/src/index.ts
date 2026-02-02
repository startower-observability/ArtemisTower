#!/usr/bin/env bun
/**
 * @artemis/cli
 *
 * Command-line interface for ArtemisTower.
 * Provides commands for initialization, control, and monitoring.
 */

import { defineCommand, runMain } from "citty";

const main = defineCommand({
  meta: {
    name: "artemis",
    version: "0.1.0",
    description: "ArtemisTower - Security-first personal AI assistant",
  },
  subCommands: {
    init: () => import("./commands/init.js").then((m) => m.default),
    start: () => import("./commands/start.js").then((m) => m.default),
    stop: () => import("./commands/stop.js").then((m) => m.default),
    status: () => import("./commands/status.js").then((m) => m.default),
    auth: () => import("./commands/auth.js").then((m) => m.default),
    config: () => import("./commands/config.js").then((m) => m.default),
    logs: () => import("./commands/logs.js").then((m) => m.default),
    chat: () => import("./commands/chat.js").then((m) => m.default),
    models: () => import("./commands/models.js").then((m) => m.default),
    // Bridge commands
    discord: () => import("./commands/discord.js").then((m) => m.default),
    telegram: () => import("./commands/telegram.js").then((m) => m.default),
    whatsapp: () => import("./commands/whatsapp.js").then((m) => m.default),
  },
});

runMain(main);
