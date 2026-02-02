import { existsSync, readFileSync, unlinkSync } from "node:fs";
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

export default defineCommand({
  meta: {
    name: "stop",
    description: "Stop ArtemisTower services",
  },
  args: {
    force: {
      type: "boolean",
      description: "Force stop without graceful shutdown",
      default: false,
    },
  },
  async run({ args }) {
    consola.start("Stopping ArtemisTower...");

    const pidFile = getPidFile();

    // Check if PID file exists
    if (!existsSync(pidFile)) {
      consola.info("ArtemisTower is not running (no PID file found)");
      return;
    }

    try {
      const pid = Number.parseInt(readFileSync(pidFile, "utf-8").trim(), 10);

      if (Number.isNaN(pid)) {
        consola.warn("Invalid PID file, removing...");
        unlinkSync(pidFile);
        return;
      }

      consola.info(`Found running process with PID: ${pid}`);

      // Try to send signal to the process
      try {
        if (args.force) {
          consola.warn("Force stopping services...");
          process.kill(pid, "SIGKILL");
        } else {
          // Send SIGTERM for graceful shutdown
          process.kill(pid, "SIGTERM");
          consola.info("Sent shutdown signal, waiting for graceful shutdown...");

          // Wait for process to exit (max 30 seconds)
          const maxWait = 30000;
          const startTime = Date.now();

          while (Date.now() - startTime < maxWait) {
            try {
              // Check if process still exists (signal 0 doesn't kill, just checks)
              process.kill(pid, 0);
              await new Promise((resolve) => setTimeout(resolve, 500));
            } catch {
              // Process no longer exists
              break;
            }
          }

          // Check if still running
          try {
            process.kill(pid, 0);
            consola.warn("Process did not exit gracefully, force killing...");
            process.kill(pid, "SIGKILL");
          } catch {
            // Process exited
          }
        }

        // Remove PID file
        if (existsSync(pidFile)) {
          unlinkSync(pidFile);
        }

        consola.success("ArtemisTower stopped successfully!");
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ESRCH") {
          // Process doesn't exist
          consola.info("Process already stopped, cleaning up PID file...");
          unlinkSync(pidFile);
        } else {
          throw error;
        }
      }
    } catch (error) {
      consola.error("Failed to stop ArtemisTower:", error);
      process.exit(1);
    }
  },
});
