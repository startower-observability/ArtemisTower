import { existsSync, readdirSync, statSync, unwatchFile, watchFile } from "node:fs";
import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, join } from "node:path";
import { defineCommand } from "citty";
import consola from "consola";

const DEFAULT_DATA_DIR = join(homedir(), ".artemis");
const LOGS_DIR = join(DEFAULT_DATA_DIR, "logs");

interface LogEntry {
  level: number;
  time: number;
  msg: string;
  service?: string;
  [key: string]: unknown;
}

const LOG_LEVELS: Record<number, { name: string; color: string }> = {
  10: { name: "TRACE", color: "\x1b[90m" },
  20: { name: "DEBUG", color: "\x1b[36m" },
  30: { name: "INFO", color: "\x1b[32m" },
  40: { name: "WARN", color: "\x1b[33m" },
  50: { name: "ERROR", color: "\x1b[31m" },
  60: { name: "FATAL", color: "\x1b[35m" },
};

const RESET = "\x1b[0m";
const DIM = "\x1b[2m";

function formatLogEntry(entry: LogEntry, json: boolean): string {
  if (json) {
    return JSON.stringify(entry);
  }

  const level = LOG_LEVELS[entry.level] ?? { name: "UNKNOWN", color: "\x1b[37m" };
  const time = new Date(entry.time).toISOString().replace("T", " ").slice(0, 19);
  const service = entry.service ? `[${entry.service}]` : "";

  // Extract extra fields (exclude standard ones)
  const extra: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(entry)) {
    if (!["level", "time", "msg", "service", "pid", "hostname"].includes(key)) {
      extra[key] = value;
    }
  }

  const extraStr = Object.keys(extra).length > 0 ? ` ${DIM}${JSON.stringify(extra)}${RESET}` : "";

  return `${DIM}${time}${RESET} ${level.color}${level.name.padEnd(5)}${RESET} ${service} ${entry.msg}${extraStr}`;
}

async function parseLogFile(filePath: string): Promise<LogEntry[]> {
  const content = await readFile(filePath, "utf-8");
  const lines = content.split("\n").filter((line) => line.trim());

  const entries: LogEntry[] = [];
  for (const line of lines) {
    try {
      const entry = JSON.parse(line) as LogEntry;
      entries.push(entry);
    } catch {
      // Not JSON, treat as plain text
      entries.push({
        level: 30,
        time: Date.now(),
        msg: line,
      });
    }
  }

  return entries;
}

function getLogFiles(): Array<{ name: string; path: string; mtime: Date }> {
  if (!existsSync(LOGS_DIR)) {
    return [];
  }

  const files = readdirSync(LOGS_DIR)
    .filter((f) => f.endsWith(".log") || f.endsWith(".json"))
    .map((f) => {
      const path = join(LOGS_DIR, f);
      const stat = statSync(path);
      return { name: f, path, mtime: stat.mtime };
    })
    .sort((a, b) => b.mtime.getTime() - a.mtime.getTime());

  return files;
}

export default defineCommand({
  meta: {
    name: "logs",
    description: "View ArtemisTower logs",
  },
  subCommands: {
    show: defineCommand({
      meta: {
        name: "show",
        description: "Show logs from a specific file or all logs",
      },
      args: {
        file: {
          type: "string",
          description: "Log file to show (default: most recent)",
          required: false,
        },
        lines: {
          type: "string",
          description: "Number of lines to show",
          default: "50",
        },
        level: {
          type: "string",
          description: "Minimum log level (trace, debug, info, warn, error, fatal)",
          default: "info",
        },
        json: {
          type: "boolean",
          description: "Output as JSON",
          default: false,
        },
        service: {
          type: "string",
          description: "Filter by service name",
          required: false,
        },
      },
      async run({ args }) {
        const files = getLogFiles();

        if (files.length === 0) {
          consola.info("No log files found.");
          consola.info(`Log directory: ${LOGS_DIR}`);
          return;
        }

        // Select file
        let targetFile = files[0];
        if (!targetFile) {
          consola.info("No log files found.");
          return;
        }
        const fileArg = args.file;
        if (fileArg && typeof fileArg === "string") {
          const found = files.find((f) => f.name === fileArg || f.name.includes(fileArg));
          if (!found) {
            consola.error(`Log file not found: ${fileArg}`);
            consola.info("Available log files:");
            for (const f of files.slice(0, 5)) {
              consola.info(`  - ${f.name}`);
            }
            process.exit(1);
          }
          targetFile = found;
        }

        try {
          const entries = await parseLogFile(targetFile.path);

          // Filter by level
          const levelArg = String(args.level ?? "info").toLowerCase();
          const levelMap: Record<string, number> = {
            trace: 10,
            debug: 20,
            info: 30,
            warn: 40,
            error: 50,
            fatal: 60,
          };
          const minLevel = levelMap[levelArg] ?? 30;

          let filtered = entries.filter((e) => e.level >= minLevel);

          // Filter by service
          const serviceArg = args.service;
          if (serviceArg && typeof serviceArg === "string") {
            filtered = filtered.filter((e) => e.service === serviceArg);
          }

          // Limit lines
          const lineCount = Number.parseInt(String(args.lines ?? "50"), 10) || 50;
          const toShow = filtered.slice(-lineCount);

          if (toShow.length === 0) {
            consola.info("No log entries match the filter.");
            return;
          }

          if (!args.json) {
            console.log();
            consola.info(`Showing ${toShow.length} entries from ${basename(targetFile.path)}`);
            console.log("-".repeat(80));
          }

          for (const entry of toShow) {
            console.log(formatLogEntry(entry, Boolean(args.json)));
          }

          if (!args.json) {
            console.log();
          }
        } catch (error) {
          consola.error(
            `Failed to read logs: ${error instanceof Error ? error.message : "Unknown error"}`
          );
          process.exit(1);
        }
      },
    }),

    tail: defineCommand({
      meta: {
        name: "tail",
        description: "Follow log file in real-time",
      },
      args: {
        file: {
          type: "string",
          description: "Log file to follow (default: most recent)",
          required: false,
        },
        json: {
          type: "boolean",
          description: "Output as JSON",
          default: false,
        },
      },
      async run({ args }) {
        const files = getLogFiles();

        if (files.length === 0) {
          consola.info("No log files found.");
          return;
        }

        let targetFile = files[0];
        if (!targetFile) {
          consola.info("No log files found.");
          return;
        }
        const fileArg = args.file;
        if (fileArg && typeof fileArg === "string") {
          const found = files.find((f) => f.name === fileArg || f.name.includes(fileArg));
          if (!found) {
            consola.error(`Log file not found: ${fileArg}`);
            process.exit(1);
          }
          targetFile = found;
        }

        const filePath = targetFile.path;
        consola.info(`Tailing ${basename(filePath)}... (Ctrl+C to stop)`);
        console.log("-".repeat(80));

        let lastSize = 0;
        try {
          const stat = statSync(filePath);
          lastSize = stat.size;
        } catch {
          // File may not exist yet
        }

        const checkFile = async () => {
          try {
            const stat = statSync(filePath);
            if (stat.size > lastSize) {
              const content = await readFile(filePath, "utf-8");
              const lines = content.split("\n").filter((l) => l.trim());

              // Estimate which lines are new
              const allContent = lines.join("\n");
              const newContent = allContent.slice(lastSize);
              const newLines = newContent.split("\n").filter((l) => l.trim());

              for (const line of newLines) {
                try {
                  const entry = JSON.parse(line) as LogEntry;
                  console.log(formatLogEntry(entry, Boolean(args.json)));
                } catch {
                  console.log(line);
                }
              }

              lastSize = stat.size;
            }
          } catch {
            // File may have been rotated
          }
        };

        // Use polling since watchFile is more reliable cross-platform
        watchFile(filePath, { interval: 1000 }, () => {
          checkFile();
        });

        // Handle exit
        process.on("SIGINT", () => {
          unwatchFile(filePath);
          console.log("\nStopped.");
          process.exit(0);
        });

        // Keep process alive
        await new Promise(() => {});
      },
    }),

    list: defineCommand({
      meta: {
        name: "list",
        description: "List available log files",
      },
      args: {
        json: {
          type: "boolean",
          description: "Output as JSON",
          default: false,
        },
      },
      async run({ args }) {
        const files = getLogFiles();

        if (files.length === 0) {
          consola.info("No log files found.");
          consola.info(`Log directory: ${LOGS_DIR}`);
          return;
        }

        if (args.json) {
          console.log(
            JSON.stringify(
              files.map((f) => ({
                name: f.name,
                path: f.path,
                modified: f.mtime.toISOString(),
              })),
              null,
              2
            )
          );
          return;
        }

        console.log();
        consola.info("Log Files:");
        console.log("-".repeat(60));

        for (const file of files) {
          const age = formatAge(file.mtime);
          const size = formatSize(statSync(file.path).size);
          console.log(`  ${file.name.padEnd(30)} ${size.padStart(10)}  ${age}`);
        }

        console.log();
        consola.info(`Directory: ${LOGS_DIR}`);
        console.log();
      },
    }),

    clear: defineCommand({
      meta: {
        name: "clear",
        description: "Clear log files",
      },
      args: {
        all: {
          type: "boolean",
          description: "Clear all log files",
          default: false,
        },
        older: {
          type: "string",
          description: "Clear logs older than N days",
          required: false,
        },
        force: {
          type: "boolean",
          description: "Skip confirmation",
          default: false,
        },
      },
      async run({ args }) {
        const files = getLogFiles();

        if (files.length === 0) {
          consola.info("No log files to clear.");
          return;
        }

        let toDelete = files;

        // Filter by age
        const olderArg = args.older;
        if (olderArg && typeof olderArg === "string") {
          const days = Number.parseInt(olderArg, 10);
          if (Number.isNaN(days) || days <= 0) {
            consola.error("Invalid days value");
            process.exit(1);
          }

          const cutoff = Date.now() - days * 24 * 60 * 60 * 1000;
          toDelete = files.filter((f) => f.mtime.getTime() < cutoff);
        } else if (!args.all) {
          consola.error("Please specify --all or --older <days>");
          return;
        }

        if (toDelete.length === 0) {
          consola.info("No log files match the criteria.");
          return;
        }

        if (!args.force) {
          consola.warn(`This will delete ${toDelete.length} log file(s).`);
          consola.info("Run with --force to confirm.");
          return;
        }

        const { unlinkSync } = await import("node:fs");
        let deleted = 0;

        for (const file of toDelete) {
          try {
            unlinkSync(file.path);
            deleted++;
          } catch (error) {
            consola.warn(
              `Failed to delete ${file.name}: ${error instanceof Error ? error.message : "Unknown error"}`
            );
          }
        }

        consola.success(`Deleted ${deleted} log file(s).`);
      },
    }),

    path: defineCommand({
      meta: {
        name: "path",
        description: "Show logs directory path",
      },
      async run() {
        console.log(LOGS_DIR);
      },
    }),
  },
});

function formatAge(date: Date): string {
  const now = Date.now();
  const diff = now - date.getTime();

  if (diff < 60 * 1000) return "just now";
  if (diff < 60 * 60 * 1000) return `${Math.floor(diff / 60 / 1000)}m ago`;
  if (diff < 24 * 60 * 60 * 1000) return `${Math.floor(diff / 60 / 60 / 1000)}h ago`;
  return `${Math.floor(diff / 24 / 60 / 60 / 1000)}d ago`;
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
