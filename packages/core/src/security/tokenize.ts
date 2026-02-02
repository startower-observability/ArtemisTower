import { createHash } from "node:crypto";

// Token format
export const VAULT_TOKEN_REGEX = /\{\{vault:([a-zA-Z0-9_\-\/]+)\}\}/g;

// Token parser
export interface ParsedToken {
  raw: string; // Full token string
  key: string; // Key path (e.g., "api-key" or "namespace/key")
  namespace?: string; // Optional namespace
  isValid: boolean;
}

export function parseToken(token: string): ParsedToken | null {
  const match = token.match(/^\{\{vault:([a-zA-Z0-9_\-\/]+)\}\}$/);
  if (!match?.[1]) {
    return null;
  }

  const key = match[1];
  const [namespace, ...rest] = key.split("/");

  const parsed: ParsedToken = {
    raw: match[0],
    key,
    isValid: true,
  };

  if (rest.length > 0 && namespace !== undefined) {
    parsed.namespace = namespace;
  }

  return parsed;
}

export function extractTokens(text: string): ParsedToken[] {
  const tokens: ParsedToken[] = [];
  const regex = new RegExp(VAULT_TOKEN_REGEX.source, "g");

  for (const match of text.matchAll(regex)) {
    const key = match[1];
    if (!key) {
      continue;
    }
    const [namespace, ...rest] = key.split("/");
    const parsed: ParsedToken = {
      raw: match[0],
      key,
      isValid: true,
    };

    if (rest.length > 0 && namespace !== undefined) {
      parsed.namespace = namespace;
    }

    tokens.push(parsed);
  }

  return tokens;
}

export function isVaultToken(text: string): boolean {
  return parseToken(text) !== null;
}

// Token store (session-scoped mapping)
export interface TokenStore {
  set(key: string, value: string): string; // Returns token
  get(token: string): string | undefined; // Returns value
  has(token: string): boolean;
  delete(token: string): boolean;
  clear(): void;
}

export function createTokenStore(): TokenStore {
  const tokenToValue = new Map<string, string>();
  const valueToToken = new Map<string, string>();

  return {
    set(key: string, value: string): string {
      const existing = valueToToken.get(value);
      if (existing) {
        return existing;
      }

      const token = `{{vault:${key}}}`;
      tokenToValue.set(token, value);
      valueToToken.set(value, token);
      return token;
    },

    get(token: string): string | undefined {
      return tokenToValue.get(token);
    },

    has(token: string): boolean {
      return tokenToValue.has(token);
    },

    delete(token: string): boolean {
      const value = tokenToValue.get(token);
      if (!value) {
        return false;
      }

      tokenToValue.delete(token);
      valueToToken.delete(value);
      return true;
    },

    clear(): void {
      tokenToValue.clear();
      valueToToken.clear();
    },
  };
}

const DEFAULT_SECRET_PATTERNS: RegExp[] = [
  // API keys
  /sk-[a-zA-Z0-9]{20,}/g,
  /sk-proj-[a-zA-Z0-9]{20,}/g,
  /sk-ant-[a-zA-Z0-9]{20,}/g,
  // Tokens
  /ghp_[a-zA-Z0-9]{36}/g,
  /gho_[a-zA-Z0-9]{36}/g,
  /github_pat_[a-zA-Z0-9_]{22,}/g,
  // Generic patterns
  /(?:api[_-]?key|apikey|secret|password|token)["']?\s*[:=]\s*["']?([^"'\s]{8,})/gi,
];

// Tokenizer (replaces secrets with tokens)
export interface TokenizerOptions {
  store: TokenStore;
  patterns?: RegExp[]; // Secret patterns to detect (defaults to redactSecrets patterns)
  prefix?: string; // Token key prefix (default: "__token")
}

export function tokenizeSecrets(
  input: string | object,
  options: TokenizerOptions
): {
  output: string | object;
  tokensCreated: string[];
} {
  const { store } = options;
  const patterns = options.patterns ?? DEFAULT_SECRET_PATTERNS;
  const prefix = options.prefix ?? "__token";
  const created = new Set<string>();

  const tokenizeString = (text: string): string => {
    let output = text;

    for (const pattern of patterns) {
      output = output.replace(pattern, (match: string, ...args: unknown[]): string => {
        const captures = args
          .slice(0, -2)
          .filter((value): value is string => typeof value === "string");
        const candidate = captures.length > 0 ? captures[captures.length - 1] : match;

        if (!candidate || isVaultToken(candidate)) {
          return match;
        }

        const hash = hashValue(candidate);
        const key = buildTokenKey(prefix, hash);
        const token = store.set(key, candidate);
        created.add(token);

        return captures.length > 0 ? match.replace(candidate, token) : token;
      });
    }

    return output;
  };

  const output = tokenizeValue(input, tokenizeString);

  return {
    output: output as string | object,
    tokensCreated: Array.from(created),
  };
}

// Detokenizer (replaces tokens with values)
export function detokenize(input: string | object, store: TokenStore): string | object {
  const detokenizeString = (text: string): string =>
    text.replace(VAULT_TOKEN_REGEX, (match, key: string) => {
      const token = `{{vault:${key}}}`;
      return store.get(token) ?? match;
    });

  return detokenizeValue(input, detokenizeString) as string | object;
}

function tokenizeValue(value: unknown, tokenizeString: (text: string) => string): unknown {
  if (typeof value === "string") {
    return tokenizeString(value);
  }

  if (Array.isArray(value)) {
    return value.map((entry) => tokenizeValue(entry, tokenizeString));
  }

  if (isPlainObject(value)) {
    const result: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value)) {
      result[key] = tokenizeValue(entry, tokenizeString);
    }
    return result;
  }

  return value;
}

function detokenizeValue(value: unknown, detokenizeString: (text: string) => string): unknown {
  if (typeof value === "string") {
    return detokenizeString(value);
  }

  if (Array.isArray(value)) {
    return value.map((entry) => detokenizeValue(entry, detokenizeString));
  }

  if (isPlainObject(value)) {
    const result: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value)) {
      result[key] = detokenizeValue(entry, detokenizeString);
    }
    return result;
  }

  return value;
}

function hashValue(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function buildTokenKey(prefix: string, hash: string): string {
  const normalized = prefix.trim().replace(/^\/+/, "").replace(/\/+$/, "");
  if (!normalized) {
    return hash;
  }

  return `${normalized}/${hash}`;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== "object") {
    return false;
  }

  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}
