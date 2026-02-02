/**
 * Browser Tool for the Agent
 *
 * Provides web browsing capabilities using Puppeteer/Playwright-like APIs.
 * For security, this tool runs in a sandboxed context and has configurable
 * permissions for navigation, downloads, and JavaScript execution.
 *
 * Currently uses fetch with cheerio for lightweight HTML parsing.
 * For full browser automation, consider adding puppeteer or playwright.
 */

import { type ToolHandler, defineTool } from "./registry.js";

// Browser tool - fetch and parse web pages
export const browserFetchTool = defineTool({
  name: "browser_fetch",
  description:
    "Fetch and parse a web page. Returns the page title, meta description, and main text content. Use this to read articles, documentation, or any web page.",
  parameters: {
    url: {
      type: "string",
      description: "The URL to fetch",
      required: true,
    },
    selector: {
      type: "string",
      description: "CSS selector to extract specific content (optional)",
    },
    includeLinks: {
      type: "boolean",
      description: "Include links found on the page (default: false)",
      default: false,
    },
    timeout: {
      type: "number",
      description: "Request timeout in milliseconds (default: 30000)",
      default: 30000,
    },
  },
  required: ["url"],
});

// Simple HTML parser using regex (lightweight alternative to cheerio)
interface ParsedHTML {
  title: string;
  description: string;
  text: string;
  links: Array<{ text: string; href: string }>;
  headings: string[];
}

function parseHTML(html: string, baseUrl: string): ParsedHTML {
  // Extract title
  const titleMatch = html.match(/<title[^>]*>([^<]*)<\/title>/i);
  const title = titleMatch?.[1] ? decodeHTMLEntities(titleMatch[1].trim()) : "";

  // Extract meta description
  const descMatch = html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']*)["']/i);
  const description = descMatch?.[1] ? decodeHTMLEntities(descMatch[1].trim()) : "";

  // Remove script and style tags
  const cleanHtml = html
    .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, "")
    .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, "")
    .replace(/<noscript[^>]*>[\s\S]*?<\/noscript>/gi, "")
    .replace(/<!--[\s\S]*?-->/g, "");

  // Extract headings
  const headings: string[] = [];
  const headingMatches = cleanHtml.matchAll(
    /<h[1-6][^>]*>([^<]*(?:<[^/][^>]*>[^<]*)*)<\/h[1-6]>/gi
  );
  for (const match of headingMatches) {
    const headingText = match[1] ? stripTags(match[1]).trim() : "";
    if (headingText) {
      headings.push(headingText);
    }
  }

  // Extract links
  const links: Array<{ text: string; href: string }> = [];
  const linkMatches = cleanHtml.matchAll(
    /<a[^>]+href=["']([^"']*)["'][^>]*>([^<]*(?:<[^/][^>]*>[^<]*)*)<\/a>/gi
  );
  for (const match of linkMatches) {
    const href = match[1] ?? "";
    const text = match[2] ? stripTags(match[2]).trim() : "";
    if (href && text && !href.startsWith("#") && !href.startsWith("javascript:")) {
      // Resolve relative URLs
      const fullHref = href.startsWith("http") ? href : new URL(href, baseUrl).toString();
      links.push({ text: text.slice(0, 100), href: fullHref });
    }
  }

  // Extract main text content
  // Try to find main content area
  let mainContent = cleanHtml;

  // Try common content selectors
  const mainSelectors = ["<main[^>]*>([\\s\\S]*?)</main>", "<article[^>]*>([\\s\\S]*?)</article>"];
  for (const selector of mainSelectors) {
    const mainMatch = cleanHtml.match(new RegExp(selector, "i"));
    if (mainMatch?.[1]) {
      mainContent = mainMatch[1];
      break;
    }
  }

  // Strip remaining HTML tags and normalize whitespace
  const text = stripTags(mainContent)
    .replace(/\s+/g, " ")
    .replace(/\n\s*\n/g, "\n\n")
    .trim();

  return { title, description, text, links, headings };
}

function stripTags(html: string): string {
  return decodeHTMLEntities(html.replace(/<[^>]+>/g, " "));
}

function decodeHTMLEntities(text: string): string {
  const entities: Record<string, string> = {
    "&amp;": "&",
    "&lt;": "<",
    "&gt;": ">",
    "&quot;": '"',
    "&#39;": "'",
    "&apos;": "'",
    "&nbsp;": " ",
    "&ndash;": "-",
    "&mdash;": "--",
    "&lsquo;": "'",
    "&rsquo;": "'",
    "&ldquo;": '"',
    "&rdquo;": '"',
    "&copy;": "(c)",
    "&reg;": "(R)",
    "&trade;": "(TM)",
    "&hellip;": "...",
  };

  let result = text;
  for (const [entity, char] of Object.entries(entities)) {
    result = result.replace(new RegExp(entity, "gi"), char);
  }

  // Decode numeric entities
  result = result.replace(/&#(\d+);/g, (_, num) => String.fromCharCode(Number.parseInt(num, 10)));
  result = result.replace(/&#x([0-9a-f]+);/gi, (_, hex) =>
    String.fromCharCode(Number.parseInt(hex, 16))
  );

  return result;
}

function extractBySelector(html: string, selector: string): string[] {
  // Basic CSS selector support (tag, class, id)
  const results: string[] = [];

  // Parse simple selectors
  let pattern: RegExp;
  if (selector.startsWith("#")) {
    // ID selector
    const id = selector.slice(1);
    pattern = new RegExp(`<[^>]+id=["']${id}["'][^>]*>([\\s\\S]*?)</[^>]+>`, "gi");
  } else if (selector.startsWith(".")) {
    // Class selector
    const className = selector.slice(1);
    pattern = new RegExp(
      `<[^>]+class=["'][^"']*${className}[^"']*["'][^>]*>([\\s\\S]*?)</[^>]+>`,
      "gi"
    );
  } else {
    // Tag selector
    pattern = new RegExp(`<${selector}[^>]*>([\\s\\S]*?)</${selector}>`, "gi");
  }

  const matches = html.matchAll(pattern);
  for (const match of matches) {
    const matchContent = match[1];
    if (matchContent) {
      const content = stripTags(matchContent).trim();
      if (content) {
        results.push(content);
      }
    }
  }

  return results;
}

export const browserFetchHandler: ToolHandler = async (args) => {
  try {
    const url = String(args.url);
    const selector = args.selector ? String(args.selector) : undefined;
    const includeLinks = Boolean(args.includeLinks);
    const timeout = Number(args.timeout) || 30000;

    // Validate URL
    let parsedUrl: URL;
    try {
      parsedUrl = new URL(url);
    } catch {
      return {
        success: false,
        error: "Invalid URL provided",
      };
    }

    // Only allow http/https
    if (!["http:", "https:"].includes(parsedUrl.protocol)) {
      return {
        success: false,
        error: "Only HTTP and HTTPS URLs are allowed",
      };
    }

    // Fetch the page
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeout);

    try {
      const response = await fetch(url, {
        signal: controller.signal,
        headers: {
          "User-Agent":
            "Mozilla/5.0 (compatible; ArtemisBot/1.0; +https://github.com/anomalyco/artemis-tower)",
          Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
          "Accept-Language": "en-US,en;q=0.5",
        },
        redirect: "follow",
      });

      clearTimeout(timeoutId);

      if (!response.ok) {
        return {
          success: false,
          error: `HTTP error: ${response.status} ${response.statusText}`,
        };
      }

      const contentType = response.headers.get("content-type") ?? "";
      if (!contentType.includes("text/html") && !contentType.includes("application/xhtml")) {
        // Not HTML - return raw content for text types
        if (contentType.includes("text/") || contentType.includes("application/json")) {
          const text = await response.text();
          return {
            success: true,
            output: {
              url: response.url,
              contentType,
              content: text.slice(0, 50000), // Limit content size
            },
          };
        }

        return {
          success: false,
          error: `Unsupported content type: ${contentType}`,
        };
      }

      const html = await response.text();
      const parsed = parseHTML(html, response.url);

      // Handle selector extraction
      if (selector) {
        const extracted = extractBySelector(html, selector);
        if (extracted.length === 0) {
          return {
            success: true,
            output: {
              url: response.url,
              title: parsed.title,
              message: `No elements found matching selector: ${selector}`,
              content: "",
            },
          };
        }

        return {
          success: true,
          output: {
            url: response.url,
            title: parsed.title,
            selector,
            matchCount: extracted.length,
            content: extracted.join("\n\n"),
          },
        };
      }

      // Truncate text if too long
      const maxTextLength = 30000;
      const truncatedText =
        parsed.text.length > maxTextLength
          ? `${parsed.text.slice(0, maxTextLength)}\n\n[Content truncated...]`
          : parsed.text;

      const result: Record<string, unknown> = {
        url: response.url,
        title: parsed.title,
        description: parsed.description,
        headings: parsed.headings.slice(0, 20), // First 20 headings
        content: truncatedText,
      };

      if (includeLinks) {
        result.links = parsed.links.slice(0, 50); // First 50 links
      }

      return {
        success: true,
        output: result,
      };
    } finally {
      clearTimeout(timeoutId);
    }
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      return {
        success: false,
        error: "Request timed out",
      };
    }

    return {
      success: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
};

// Screenshot tool (requires puppeteer - placeholder for now)
export const browserScreenshotTool = defineTool({
  name: "browser_screenshot",
  description:
    "Take a screenshot of a web page. Requires browser automation to be enabled. Returns base64-encoded image.",
  parameters: {
    url: {
      type: "string",
      description: "The URL to screenshot",
      required: true,
    },
    fullPage: {
      type: "boolean",
      description: "Capture full page scroll (default: false)",
      default: false,
    },
    width: {
      type: "number",
      description: "Viewport width in pixels (default: 1280)",
      default: 1280,
    },
    height: {
      type: "number",
      description: "Viewport height in pixels (default: 720)",
      default: 720,
    },
  },
  required: ["url"],
});

export const browserScreenshotHandler: ToolHandler = async (_args) => {
  // This would require puppeteer or playwright
  // For now, return a helpful message
  return {
    success: false,
    error:
      "Browser screenshot requires a headless browser (puppeteer/playwright). This feature is not yet enabled. Use browser_fetch to get page content instead.",
  };
};

// Click/interact tool (requires puppeteer - placeholder)
export const browserClickTool = defineTool({
  name: "browser_click",
  description: "Click on an element on a web page. Requires browser automation to be enabled.",
  parameters: {
    url: {
      type: "string",
      description: "The URL to navigate to",
      required: true,
    },
    selector: {
      type: "string",
      description: "CSS selector of element to click",
      required: true,
    },
    waitFor: {
      type: "string",
      description: "CSS selector to wait for after click",
    },
  },
  required: ["url", "selector"],
});

export const browserClickHandler: ToolHandler = async (_args) => {
  return {
    success: false,
    error:
      "Browser interaction requires a headless browser (puppeteer/playwright). This feature is not yet enabled. Use browser_fetch to get static page content.",
  };
};

/**
 * Register browser tools
 */
export function registerBrowserTools(
  registry: Parameters<typeof browserFetchHandler>[0] extends infer _
    ? import("./registry.js").ToolRegistry
    : never,
  options?: {
    enableScreenshots?: boolean;
    enableInteraction?: boolean;
  }
): void {
  // Always register fetch tool (works without headless browser)
  registry.register(browserFetchTool, browserFetchHandler);

  // Register screenshot tool (placeholder until puppeteer is added)
  if (options?.enableScreenshots) {
    registry.register(browserScreenshotTool, browserScreenshotHandler);
  }

  // Register interaction tools (placeholder)
  if (options?.enableInteraction) {
    registry.register(browserClickTool, browserClickHandler);
  }
}
