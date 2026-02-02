/**
 * @artemis/gateway - PII Stripper
 *
 * Detects and redacts Personally Identifiable Information (PII)
 * from user messages before they are sent to LLMs.
 */

export interface PIIMatch {
  /** Type of PII detected */
  type: PIIType;
  /** Original value (for logging, not exposed) */
  original: string;
  /** Redacted replacement */
  replacement: string;
  /** Start index in original string */
  start: number;
  /** End index in original string */
  end: number;
  /** Confidence score 0-1 */
  confidence: number;
}

export type PIIType =
  | "email"
  | "phone"
  | "ssn"
  | "credit_card"
  | "ip_address"
  | "address"
  | "name"
  | "date_of_birth"
  | "passport"
  | "driver_license"
  | "bank_account"
  | "api_key"
  | "password"
  | "custom";

export interface PIIStripResult {
  /** Sanitized content with PII redacted */
  sanitized: string;
  /** Whether any PII was found */
  hasPII: boolean;
  /** List of PII matches found */
  matches: PIIMatch[];
  /** Summary of PII types found */
  summary: Record<PIIType, number>;
}

export interface PIIStripperOptions {
  /** PII types to detect (default: all) */
  types?: PIIType[];
  /** Replacement format: "type" = [EMAIL], "asterisk" = ***, "hash" = ### */
  replacementFormat?: "type" | "asterisk" | "hash" | "redacted";
  /** Custom patterns to add */
  customPatterns?: Array<{
    name: string;
    pattern: RegExp;
    type: PIIType;
    confidence?: number;
  }>;
  /** Minimum confidence to consider a match (0-1) */
  minConfidence?: number;
}

export interface PIIStripper {
  /** Strip PII from content */
  strip(content: string): PIIStripResult;

  /** Check if content contains PII without modifying */
  detect(content: string): PIIMatch[];

  /** Add a custom pattern */
  addPattern(name: string, pattern: RegExp, type: PIIType, confidence?: number): void;

  /** Remove a pattern by name */
  removePattern(name: string): boolean;

  /** Get all registered patterns */
  getPatterns(): Array<{ name: string; pattern: RegExp; type: PIIType }>;
}

interface PatternDef {
  name: string;
  pattern: RegExp;
  type: PIIType;
  confidence: number;
}

// PII detection patterns
const DEFAULT_PATTERNS: PatternDef[] = [
  // Email addresses
  {
    name: "email",
    pattern: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Z|a-z]{2,}\b/g,
    type: "email",
    confidence: 0.95,
  },

  // Phone numbers (various formats)
  {
    name: "phone_us",
    pattern: /\b(?:\+1[-.\s]?)?\(?[2-9]\d{2}\)?[-.\s]?\d{3}[-.\s]?\d{4}\b/g,
    type: "phone",
    confidence: 0.85,
  },
  {
    name: "phone_intl",
    pattern: /\b\+[1-9]\d{1,14}\b/g,
    type: "phone",
    confidence: 0.8,
  },

  // Social Security Numbers (US)
  {
    name: "ssn",
    pattern: /\b\d{3}[-.\s]?\d{2}[-.\s]?\d{4}\b/g,
    type: "ssn",
    confidence: 0.9,
  },

  // Credit card numbers
  {
    name: "credit_card_visa",
    pattern: /\b4\d{3}[-.\s]?\d{4}[-.\s]?\d{4}[-.\s]?\d{4}\b/g,
    type: "credit_card",
    confidence: 0.95,
  },
  {
    name: "credit_card_mc",
    pattern: /\b5[1-5]\d{2}[-.\s]?\d{4}[-.\s]?\d{4}[-.\s]?\d{4}\b/g,
    type: "credit_card",
    confidence: 0.95,
  },
  {
    name: "credit_card_amex",
    pattern: /\b3[47]\d{2}[-.\s]?\d{6}[-.\s]?\d{5}\b/g,
    type: "credit_card",
    confidence: 0.95,
  },

  // IP addresses
  {
    name: "ipv4",
    pattern: /\b(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(?:\.(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}\b/g,
    type: "ip_address",
    confidence: 0.9,
  },
  {
    name: "ipv6",
    pattern: /\b(?:[0-9a-fA-F]{1,4}:){7}[0-9a-fA-F]{1,4}\b/g,
    type: "ip_address",
    confidence: 0.9,
  },

  // Date of birth patterns
  {
    name: "dob_us",
    pattern: /\b(?:0[1-9]|1[0-2])[-/](?:0[1-9]|[12]\d|3[01])[-/](?:19|20)\d{2}\b/g,
    type: "date_of_birth",
    confidence: 0.7,
  },
  {
    name: "dob_iso",
    pattern: /\b(?:19|20)\d{2}[-/](?:0[1-9]|1[0-2])[-/](?:0[1-9]|[12]\d|3[01])\b/g,
    type: "date_of_birth",
    confidence: 0.7,
  },

  // API keys and secrets
  {
    name: "api_key_openai",
    pattern: /\bsk-[A-Za-z0-9]{20,}\b/g,
    type: "api_key",
    confidence: 0.99,
  },
  {
    name: "api_key_anthropic",
    pattern: /\bsk-ant-[A-Za-z0-9-]{20,}\b/g,
    type: "api_key",
    confidence: 0.99,
  },
  {
    name: "api_key_generic",
    pattern: /\b(?:api[_-]?key|secret|token)[=:]\s*["']?([A-Za-z0-9_-]{20,})["']?\b/gi,
    type: "api_key",
    confidence: 0.85,
  },
  {
    name: "bearer_token",
    pattern: /\bBearer\s+[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g,
    type: "api_key",
    confidence: 0.95,
  },

  // Password patterns (in common formats)
  {
    name: "password_field",
    pattern: /\b(?:password|passwd|pwd)[=:]\s*["']?([^\s"']{4,})["']?\b/gi,
    type: "password",
    confidence: 0.9,
  },

  // Bank account numbers
  {
    name: "iban",
    pattern: /\b[A-Z]{2}\d{2}[A-Z0-9]{4}\d{7}(?:[A-Z0-9]?){0,16}\b/g,
    type: "bank_account",
    confidence: 0.9,
  },
  {
    name: "routing_number",
    pattern: /\b\d{9}\b(?=.*(?:routing|aba|bank))/gi,
    type: "bank_account",
    confidence: 0.7,
  },

  // Passport numbers (generic)
  {
    name: "passport_us",
    pattern: /\b[A-Z]\d{8}\b/g,
    type: "passport",
    confidence: 0.6,
  },

  // Driver's license (US - varies by state, generic pattern)
  {
    name: "drivers_license",
    pattern: /\b[A-Z]{1,2}\d{5,8}\b/g,
    type: "driver_license",
    confidence: 0.5,
  },

  // Street addresses (simplified)
  {
    name: "address_us",
    pattern:
      /\b\d{1,5}\s+(?:[A-Z][a-z]+\s+){1,3}(?:Street|St|Avenue|Ave|Boulevard|Blvd|Road|Rd|Drive|Dr|Lane|Ln|Court|Ct|Way|Circle|Cir)\.?\s*(?:#\s*\d+|Apt\.?\s*\d+|Suite\s*\d+)?\b/gi,
    type: "address",
    confidence: 0.75,
  },

  // ZIP codes with context
  {
    name: "zipcode_us",
    pattern: /\b\d{5}(?:-\d{4})?\b(?=.*(?:zip|postal|address))/gi,
    type: "address",
    confidence: 0.6,
  },
];

/**
 * Create a PII stripper instance
 */
export function createPIIStripper(options: PIIStripperOptions = {}): PIIStripper {
  const { types, replacementFormat = "type", customPatterns = [], minConfidence = 0.5 } = options;

  // Initialize patterns
  const patterns: PatternDef[] = [...DEFAULT_PATTERNS];

  // Add custom patterns
  for (const custom of customPatterns) {
    patterns.push({
      name: custom.name,
      pattern: custom.pattern,
      type: custom.type,
      confidence: custom.confidence ?? 0.8,
    });
  }

  function formatReplacement(type: PIIType, original: string): string {
    switch (replacementFormat) {
      case "type":
        return `[${type.toUpperCase()}]`;
      case "asterisk":
        return "*".repeat(Math.min(original.length, 10));
      case "hash":
        return "#".repeat(Math.min(original.length, 10));
      case "redacted":
        return "[REDACTED]";
      default:
        return `[${type.toUpperCase()}]`;
    }
  }

  function detectMatches(content: string): PIIMatch[] {
    const matches: PIIMatch[] = [];
    const seenRanges = new Set<string>();

    for (const patternDef of patterns) {
      // Skip if type filtering is enabled and this type is not included
      if (types && !types.includes(patternDef.type)) {
        continue;
      }

      // Skip if confidence is too low
      if (patternDef.confidence < minConfidence) {
        continue;
      }

      // Reset regex state for global patterns
      const regex = new RegExp(patternDef.pattern.source, patternDef.pattern.flags);
      let match: RegExpExecArray | null = regex.exec(content);

      while (match !== null) {
        const start = match.index;
        const end = start + match[0].length;
        const rangeKey = `${start}-${end}`;

        // Skip overlapping matches
        if (!seenRanges.has(rangeKey)) {
          seenRanges.add(rangeKey);

          matches.push({
            type: patternDef.type,
            original: match[0],
            replacement: formatReplacement(patternDef.type, match[0]),
            start,
            end,
            confidence: patternDef.confidence,
          });
        }

        match = regex.exec(content);
      }
    }

    // Sort by start position (descending) for safe replacement
    return matches.sort((a, b) => b.start - a.start);
  }

  return {
    strip(content: string): PIIStripResult {
      const matches = detectMatches(content);

      if (matches.length === 0) {
        return {
          sanitized: content,
          hasPII: false,
          matches: [],
          summary: {} as Record<PIIType, number>,
        };
      }

      // Build summary
      const summary: Record<PIIType, number> = {} as Record<PIIType, number>;
      for (const match of matches) {
        summary[match.type] = (summary[match.type] ?? 0) + 1;
      }

      // Apply replacements (matches are sorted descending by start)
      let sanitized = content;
      for (const match of matches) {
        sanitized =
          sanitized.slice(0, match.start) + match.replacement + sanitized.slice(match.end);
      }

      // Re-sort matches by start position (ascending) for output
      const sortedMatches = [...matches].sort((a, b) => a.start - b.start);

      return {
        sanitized,
        hasPII: true,
        matches: sortedMatches,
        summary,
      };
    },

    detect(content: string): PIIMatch[] {
      return detectMatches(content).sort((a, b) => a.start - b.start);
    },

    addPattern(name: string, pattern: RegExp, type: PIIType, confidence = 0.8): void {
      patterns.push({ name, pattern, type, confidence });
    },

    removePattern(name: string): boolean {
      const index = patterns.findIndex((p) => p.name === name);
      if (index >= 0) {
        patterns.splice(index, 1);
        return true;
      }
      return false;
    },

    getPatterns(): Array<{ name: string; pattern: RegExp; type: PIIType }> {
      return patterns.map((p) => ({ name: p.name, pattern: p.pattern, type: p.type }));
    },
  };
}

/**
 * Quick utility to strip PII from a string
 */
export function stripPII(content: string, options?: PIIStripperOptions): string {
  const stripper = createPIIStripper(options);
  return stripper.strip(content).sanitized;
}

/**
 * Quick utility to check if content contains PII
 */
export function containsPII(content: string, options?: PIIStripperOptions): boolean {
  const stripper = createPIIStripper(options);
  return stripper.detect(content).length > 0;
}
