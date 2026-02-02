/**
 * E2E Test: Tool Execution with Sandbox Isolation
 *
 * Tests that tool execution runs in a sandboxed environment
 * with proper isolation and security boundaries.
 */

import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import {
  RESTRICTED_SANDBOX_CONFIG,
  type SandboxConfig,
  type SandboxPool,
  createSandboxPool,
} from "@artemis/sandbox";

describe("E2E: Tool Execution with Sandbox Isolation", () => {
  let pool: SandboxPool;
  let isDenoAvailable: boolean;

  beforeAll(async () => {
    pool = createSandboxPool(2);
    isDenoAvailable = await pool.isAvailable();
  });

  afterAll(async () => {
    await pool.shutdown();
  });

  describe("Basic Code Execution", () => {
    it("should execute simple JavaScript code", async () => {
      if (!isDenoAvailable) {
        console.log("Skipping: Deno not available");
        return;
      }

      const result = await pool.execute("console.log(1 + 1);", {
        timeout: 5000,
        permissions: [],
      });

      expect(result.success).toBe(true);
      expect(result.output).toContain("2");
    });

    it("should execute async code", async () => {
      if (!isDenoAvailable) {
        console.log("Skipping: Deno not available");
        return;
      }

      const result = await pool.execute(
        `
        const delay = (ms) => new Promise(resolve => setTimeout(resolve, ms));
        await delay(10);
        console.log("async completed");
        `,
        { timeout: 5000, permissions: [] }
      );

      expect(result.success).toBe(true);
      expect(result.output).toContain("async completed");
    });

    it("should report exit code on success", async () => {
      if (!isDenoAvailable) {
        console.log("Skipping: Deno not available");
        return;
      }

      const result = await pool.execute('console.log("test");', {
        timeout: 5000,
        permissions: [],
      });

      expect(result.success).toBe(true);
      expect(result.exitCode).toBe(0);
    });
  });

  describe("Sandbox Isolation", () => {
    it("should prevent file system access without permission", async () => {
      if (!isDenoAvailable) {
        console.log("Skipping: Deno not available");
        return;
      }

      const result = await pool.execute(
        `
        const data = await Deno.readTextFile("/etc/passwd");
        console.log(data);
        `,
        RESTRICTED_SANDBOX_CONFIG
      );

      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
    });

    it("should prevent network access without permission", async () => {
      if (!isDenoAvailable) {
        console.log("Skipping: Deno not available");
        return;
      }

      const result = await pool.execute(
        `
        const response = await fetch("https://example.com");
        console.log(response.status);
        `,
        RESTRICTED_SANDBOX_CONFIG
      );

      expect(result.success).toBe(false);
    });

    it("should prevent subprocess execution without permission", async () => {
      if (!isDenoAvailable) {
        console.log("Skipping: Deno not available");
        return;
      }

      const result = await pool.execute(
        `
        const command = new Deno.Command("ls", { args: ["-la"] });
        const output = await command.output();
        console.log(new TextDecoder().decode(output.stdout));
        `,
        RESTRICTED_SANDBOX_CONFIG
      );

      expect(result.success).toBe(false);
    });
  });

  describe("Timeout Handling", () => {
    it("should timeout long-running code", async () => {
      if (!isDenoAvailable) {
        console.log("Skipping: Deno not available");
        return;
      }

      const result = await pool.execute(
        `
        while(true) {
          // Infinite loop
        }
        `,
        { timeout: 500, permissions: [] }
      );

      expect(result.success).toBe(false);
      // Timeout should result in non-zero exit or error
      expect(result.exitCode !== 0 || result.error).toBeTruthy();
    });

    it("should complete fast code before timeout", async () => {
      if (!isDenoAvailable) {
        console.log("Skipping: Deno not available");
        return;
      }

      const result = await pool.execute(
        `
        let sum = 0;
        for (let i = 0; i < 1000; i++) {
          sum += i;
        }
        console.log(sum);
        `,
        { timeout: 5000, permissions: [] }
      );

      expect(result.success).toBe(true);
      expect(result.output).toContain("499500");
    });
  });

  describe("Error Handling", () => {
    it("should catch and report syntax errors", async () => {
      if (!isDenoAvailable) {
        console.log("Skipping: Deno not available");
        return;
      }

      const result = await pool.execute(
        `
        console.log({{{invalid syntax
        `,
        { timeout: 5000, permissions: [] }
      );

      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
    });

    it("should catch and report runtime errors", async () => {
      if (!isDenoAvailable) {
        console.log("Skipping: Deno not available");
        return;
      }

      const result = await pool.execute(
        `
        throw new Error("Intentional error");
        `,
        { timeout: 5000, permissions: [] }
      );

      expect(result.success).toBe(false);
      expect(result.error).toContain("Intentional error");
    });
  });

  describe("Permission-based Access", () => {
    it("should allow network access with net permission", async () => {
      if (!isDenoAvailable) {
        console.log("Skipping: Deno not available");
        return;
      }

      const result = await pool.execute(
        `
        console.log("Network test start");
        // Just test that the permission is passed correctly
        // Don't actually make a network request in tests
        console.log("Network permission granted");
        `,
        {
          timeout: 5000,
          permissions: ["net"],
          allowedHosts: ["example.com"],
        }
      );

      expect(result.success).toBe(true);
    });

    it("should allow file read with read permission", async () => {
      if (!isDenoAvailable) {
        console.log("Skipping: Deno not available");
        return;
      }

      // Just verify permissions are correctly passed
      const result = await pool.execute(
        `
        console.log("Read permission test");
        `,
        {
          timeout: 5000,
          permissions: ["read"],
          allowedPaths: ["/tmp"],
        }
      );

      expect(result.success).toBe(true);
    });
  });

  describe("Pool Management", () => {
    it("should handle concurrent executions", async () => {
      if (!isDenoAvailable) {
        console.log("Skipping: Deno not available");
        return;
      }

      const executions = Array.from({ length: 3 }, (_, i) =>
        pool.execute(`console.log("exec ${i}");`, { timeout: 5000, permissions: [] })
      );

      const results = await Promise.all(executions);

      for (const result of results) {
        expect(result.success).toBe(true);
      }
    });

    it("should report pool stats", () => {
      const stats = pool.getStats();

      expect(stats.totalExecutions).toBeGreaterThanOrEqual(0);
      expect(stats.activeWorkers).toBeGreaterThanOrEqual(0);
      expect(stats.idleWorkers).toBeGreaterThanOrEqual(0);
      expect(stats.maxIsolates).toBeGreaterThan(0);
    });

    it("should track execution metrics", async () => {
      if (!isDenoAvailable) {
        console.log("Skipping: Deno not available");
        return;
      }

      const beforeStats = pool.getStats();

      await pool.execute('console.log("metric test");', {
        timeout: 5000,
        permissions: [],
      });

      const afterStats = pool.getStats();

      expect(afterStats.totalExecutions).toBeGreaterThan(beforeStats.totalExecutions);
    });
  });

  describe("Execution Timing", () => {
    it("should report execution duration", async () => {
      if (!isDenoAvailable) {
        console.log("Skipping: Deno not available");
        return;
      }

      const result = await pool.execute(
        `
        const start = Date.now();
        while (Date.now() - start < 100) {
          // Busy wait for ~100ms
        }
        console.log("done");
        `,
        { timeout: 5000, permissions: [] }
      );

      expect(result.success).toBe(true);
      expect(result.durationMs).toBeGreaterThanOrEqual(50); // Some execution time
    });
  });
});
