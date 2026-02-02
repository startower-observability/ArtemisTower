/**
 * Built-in tools for the agent
 */

import { existsSync } from "node:fs";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { dirname, join, relative } from "node:path";
import type { ToolDefinition } from "@artemis/core";
import { type ToolHandler, type ToolRegistry, defineTool } from "./registry.js";

// File read tool
export const readFileTool = defineTool({
  name: "read_file",
  description: "Read the contents of a file. Use this to examine file contents.",
  parameters: {
    path: {
      type: "string",
      description: "The path to the file to read",
      required: true,
    },
    encoding: {
      type: "string",
      description: "File encoding (default: utf-8)",
      default: "utf-8",
    },
  },
  required: ["path"],
});

export const readFileHandler: ToolHandler = async (args) => {
  try {
    const path = String(args.path);
    const encoding = (args.encoding as BufferEncoding) ?? "utf-8";

    const content = await readFile(path, { encoding });

    return {
      success: true,
      output: {
        path,
        content,
        size: content.length,
      },
    };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
};

// File write tool
export const writeFileTool = defineTool({
  name: "write_file",
  description: "Write content to a file. Creates the file if it doesn't exist.",
  parameters: {
    path: {
      type: "string",
      description: "The path to the file to write",
      required: true,
    },
    content: {
      type: "string",
      description: "The content to write to the file",
      required: true,
    },
    encoding: {
      type: "string",
      description: "File encoding (default: utf-8)",
      default: "utf-8",
    },
  },
  required: ["path", "content"],
});

export const writeFileHandler: ToolHandler = async (args) => {
  try {
    const path = String(args.path);
    const content = String(args.content);
    const encoding = (args.encoding as BufferEncoding) ?? "utf-8";

    // Ensure directory exists
    const dir = dirname(path);
    if (!existsSync(dir)) {
      await mkdir(dir, { recursive: true });
    }

    await writeFile(path, content, { encoding });

    return {
      success: true,
      output: {
        path,
        bytesWritten: Buffer.byteLength(content, encoding),
      },
    };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
};

// List directory tool
export const listDirTool = defineTool({
  name: "list_directory",
  description: "List the contents of a directory.",
  parameters: {
    path: {
      type: "string",
      description: "The path to the directory to list",
      required: true,
    },
    recursive: {
      type: "boolean",
      description: "Whether to list recursively (default: false)",
      default: false,
    },
  },
  required: ["path"],
});

export const listDirHandler: ToolHandler = async (args) => {
  try {
    const basePath = String(args.path);
    const recursive = Boolean(args.recursive);

    async function listRecursive(dir: string): Promise<string[]> {
      const entries = await readdir(dir, { withFileTypes: true });
      const files: string[] = [];

      for (const entry of entries) {
        const fullPath = join(dir, entry.name);
        const relativePath = relative(basePath, fullPath);

        if (entry.isDirectory()) {
          files.push(`${relativePath}/`);
          if (recursive) {
            const subFiles = await listRecursive(fullPath);
            files.push(...subFiles);
          }
        } else {
          files.push(relativePath);
        }
      }

      return files;
    }

    const entries = await listRecursive(basePath);

    return {
      success: true,
      output: {
        path: basePath,
        entries,
        count: entries.length,
      },
    };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
};

// Shell command tool (restricted)
export const shellTool = defineTool({
  name: "shell",
  description:
    "Execute a shell command. Use with caution. Only safe, read-only commands are allowed without approval.",
  parameters: {
    command: {
      type: "string",
      description: "The command to execute",
      required: true,
    },
    cwd: {
      type: "string",
      description: "Working directory for the command",
    },
    timeout: {
      type: "number",
      description: "Timeout in milliseconds (default: 30000)",
      default: 30000,
    },
  },
  required: ["command"],
});

// List of safe commands that don't need approval
const SAFE_COMMANDS = [
  "ls",
  "dir",
  "pwd",
  "echo",
  "cat",
  "head",
  "tail",
  "grep",
  "find",
  "which",
  "whereis",
  "type",
  "file",
  "wc",
  "date",
  "whoami",
  "hostname",
  "uname",
  "env",
  "printenv",
];

export function createShellHandler(options?: {
  allowedCommands?: string[];
  requireApproval?: (command: string) => Promise<boolean>;
}): ToolHandler {
  const allowedCommands = options?.allowedCommands ?? SAFE_COMMANDS;

  return async (args) => {
    try {
      const command = String(args.command);
      const cwd = args.cwd ? String(args.cwd) : process.cwd();
      const timeout = Number(args.timeout) || 30000;

      // Check if command is in allowed list
      const baseCommand = command.split(/\s+/)[0]?.toLowerCase() ?? "";
      const isSafe = allowedCommands.some(
        (cmd) => baseCommand === cmd || baseCommand.endsWith(`/${cmd}`)
      );

      if (!isSafe && options?.requireApproval) {
        const approved = await options.requireApproval(command);
        if (!approved) {
          return {
            success: false,
            error: "Command execution was not approved",
          };
        }
      }

      // Execute with Bun
      const proc = Bun.spawn(["sh", "-c", command], {
        cwd,
        stdout: "pipe",
        stderr: "pipe",
      });

      // Set up timeout
      const timeoutPromise = new Promise<never>((_, reject) => {
        setTimeout(() => {
          proc.kill();
          reject(new Error(`Command timed out after ${timeout}ms`));
        }, timeout);
      });

      // Wait for process
      const exitCode = await Promise.race([proc.exited, timeoutPromise]);

      const stdout = await new Response(proc.stdout).text();
      const stderr = await new Response(proc.stderr).text();

      if (exitCode !== 0) {
        return {
          success: false,
          error: stderr || `Command exited with code ${exitCode}`,
          output: { stdout, stderr, exitCode },
        };
      }

      return {
        success: true,
        output: {
          stdout: stdout.trim(),
          stderr: stderr.trim(),
          exitCode,
        },
      };
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  };
}

// Web search tool - supports Brave, Tavily, and SerpAPI
export const webSearchTool = defineTool({
  name: "web_search",
  description:
    "Search the web for current information. Use this when you need up-to-date information about topics, news, or facts that may have changed since your knowledge cutoff.",
  parameters: {
    query: {
      type: "string",
      description: "The search query - be specific and clear",
      required: true,
    },
    limit: {
      type: "number",
      description: "Maximum number of results (default: 5, max: 10)",
      default: 5,
    },
  },
  required: ["query"],
});

interface SearchResult {
  title: string;
  url: string;
  snippet: string;
  publishedDate?: string | undefined;
}

interface SearchResponse {
  results: SearchResult[];
  provider: string;
}

async function searchWithBrave(query: string, limit: number): Promise<SearchResponse> {
  const apiKey = process.env.BRAVE_SEARCH_API_KEY;
  if (!apiKey) {
    throw new Error("BRAVE_SEARCH_API_KEY not set");
  }

  const response = await fetch(
    `https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(query)}&count=${limit}`,
    {
      headers: {
        Accept: "application/json",
        "Accept-Encoding": "gzip",
        "X-Subscription-Token": apiKey,
      },
    }
  );

  if (!response.ok) {
    throw new Error(`Brave search failed: ${response.status}`);
  }

  const data = (await response.json()) as {
    web?: {
      results?: Array<{
        title?: string;
        url?: string;
        description?: string;
        age?: string;
      }>;
    };
  };

  const results: SearchResult[] = (data.web?.results ?? []).map((r) => ({
    title: r.title ?? "",
    url: r.url ?? "",
    snippet: r.description ?? "",
    publishedDate: r.age,
  }));

  return { results, provider: "Brave" };
}

async function searchWithTavily(query: string, limit: number): Promise<SearchResponse> {
  const apiKey = process.env.TAVILY_API_KEY;
  if (!apiKey) {
    throw new Error("TAVILY_API_KEY not set");
  }

  const response = await fetch("https://api.tavily.com/search", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      api_key: apiKey,
      query,
      max_results: limit,
      search_depth: "basic",
      include_answer: false,
    }),
  });

  if (!response.ok) {
    throw new Error(`Tavily search failed: ${response.status}`);
  }

  const data = (await response.json()) as {
    results?: Array<{
      title?: string;
      url?: string;
      content?: string;
      published_date?: string;
    }>;
  };

  const results: SearchResult[] = (data.results ?? []).map((r) => ({
    title: r.title ?? "",
    url: r.url ?? "",
    snippet: r.content ?? "",
    publishedDate: r.published_date,
  }));

  return { results, provider: "Tavily" };
}

async function searchWithSerpAPI(query: string, limit: number): Promise<SearchResponse> {
  const apiKey = process.env.SERPAPI_API_KEY;
  if (!apiKey) {
    throw new Error("SERPAPI_API_KEY not set");
  }

  const response = await fetch(
    `https://serpapi.com/search.json?q=${encodeURIComponent(query)}&num=${limit}&api_key=${apiKey}`
  );

  if (!response.ok) {
    throw new Error(`SerpAPI search failed: ${response.status}`);
  }

  const data = (await response.json()) as {
    organic_results?: Array<{
      title?: string;
      link?: string;
      snippet?: string;
      date?: string;
    }>;
  };

  const results: SearchResult[] = (data.organic_results ?? []).map((r) => ({
    title: r.title ?? "",
    url: r.link ?? "",
    snippet: r.snippet ?? "",
    publishedDate: r.date,
  }));

  return { results, provider: "SerpAPI" };
}

export const webSearchHandler: ToolHandler = async (args) => {
  const query = String(args.query ?? "");
  if (!query.trim()) {
    return {
      success: false,
      error: "Search query is required",
    };
  }

  const limit = Math.min(Math.max(1, Number(args.limit) || 5), 10);

  // Try providers in order of preference based on available API keys
  const providers = [
    { name: "Tavily", search: searchWithTavily, key: "TAVILY_API_KEY" },
    { name: "Brave", search: searchWithBrave, key: "BRAVE_SEARCH_API_KEY" },
    { name: "SerpAPI", search: searchWithSerpAPI, key: "SERPAPI_API_KEY" },
  ];

  // Find first available provider
  const available = providers.find((p) => process.env[p.key]);

  if (!available) {
    return {
      success: false,
      error:
        "No search API configured. Please set one of: TAVILY_API_KEY, BRAVE_SEARCH_API_KEY, or SERPAPI_API_KEY",
    };
  }

  try {
    const response = await available.search(query, limit);

    if (response.results.length === 0) {
      return {
        success: true,
        output: {
          message: "No results found for the query.",
          query,
          provider: response.provider,
          results: [],
        },
      };
    }

    // Format results for LLM consumption
    const formattedResults = response.results.map((r, i) => ({
      rank: i + 1,
      title: r.title,
      url: r.url,
      snippet: r.snippet,
      ...(r.publishedDate && { date: r.publishedDate }),
    }));

    return {
      success: true,
      output: {
        query,
        provider: response.provider,
        resultCount: formattedResults.length,
        results: formattedResults,
      },
    };
  } catch (error) {
    return {
      success: false,
      error: `Search failed: ${error instanceof Error ? error.message : String(error)}`,
    };
  }
};

// Think tool - for explicit reasoning
export const thinkTool = defineTool({
  name: "think",
  description:
    "Use this tool to think through a problem step by step. This helps organize your reasoning.",
  parameters: {
    thought: {
      type: "string",
      description: "Your thought or reasoning step",
      required: true,
    },
  },
  required: ["thought"],
});

export const thinkHandler: ToolHandler = async (args) => {
  return {
    success: true,
    output: {
      thought: String(args.thought),
      note: "Thought recorded. Continue with your reasoning or take action.",
    },
  };
};

export const maintenanceInfoTool = defineTool({
  name: "maintenance_info",
  description: "Provides system status and available alternatives when in degraded mode",
  parameters: {
    query: {
      type: "string",
      description: "Optional question about system status or alternatives",
    },
  },
  category: "essential",
});

export const maintenanceInfoHandler: ToolHandler = async (_args, context) => {
  const mode = context?.operationMode ?? "unknown";
  const availableTools = context?.availableTools ?? [];
  const result = {
    mode,
    message: `System is operating in ${mode} mode with limited functionality.`,
    availableTools,
    suggestion:
      "Please use available tools or try again later when full functionality is restored.",
  };

  return {
    success: true,
    result,
    output: result,
  };
};

export function createMaintenanceResponder(): ToolDefinition {
  return maintenanceInfoTool;
}

/**
 * Register all built-in tools
 */
export function registerBuiltinTools(
  registry: ToolRegistry,
  options?: {
    enableShell?: boolean;
    shellApprovalHandler?: (command: string) => Promise<boolean>;
  }
): void {
  // File tools
  registry.register(readFileTool, readFileHandler);
  registry.register(writeFileTool, writeFileHandler);
  registry.register(listDirTool, listDirHandler);

  // Shell tool (optional)
  if (options?.enableShell !== false) {
    const shellOptions: Parameters<typeof createShellHandler>[0] = {};
    if (options?.shellApprovalHandler) {
      shellOptions.requireApproval = options.shellApprovalHandler;
    }
    registry.register(shellTool, createShellHandler(shellOptions));
  }

  // Utility tools
  registry.register(thinkTool, thinkHandler);
  registry.register(webSearchTool, webSearchHandler);
  registry.register(maintenanceInfoTool, maintenanceInfoHandler);
}
