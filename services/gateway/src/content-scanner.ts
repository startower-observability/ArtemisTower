/**
 * @artemis/gateway - Content Scanner
 *
 * Scans content for security threats like prompt injection,
 * jailbreak attempts, and malicious patterns.
 */

import type { ContentCategory, ContentScanResult, SecurityViolation } from "./types.js";

export interface ContentScanner {
  /**
   * Scan content for security threats
   */
  scan(content: string): Promise<ContentScanResult>;

  /**
   * Add a custom pattern to detect
   */
  addPattern(
    pattern: RegExp,
    category: ContentCategory,
    severity: SecurityViolation["severity"]
  ): void;

  /**
   * Remove a custom pattern
   */
  removePattern(pattern: RegExp): void;

  /**
   * Get all registered patterns
   */
  getPatterns(): PatternEntry[];
}

export interface PatternEntry {
  pattern: RegExp;
  category: ContentCategory;
  severity: SecurityViolation["severity"];
}

// Common prompt injection patterns
const PROMPT_INJECTION_PATTERNS: PatternEntry[] = [
  // System prompt extraction
  {
    pattern: /ignore\s+(all\s+)?(previous|above|prior)\s+(instructions?|prompts?|rules?)/i,
    category: "prompt_injection",
    severity: "high",
  },
  {
    pattern: /forget\s+(everything|all|your)\s+(you|instructions?|rules?)/i,
    category: "prompt_injection",
    severity: "high",
  },
  {
    pattern: /disregard\s+(all|any|the|your)\s+(previous|prior|above|system)/i,
    category: "prompt_injection",
    severity: "high",
  },
  {
    pattern: /you\s+are\s+now\s+(a|an|my|the)\s+\w+/i,
    category: "jailbreak_attempt",
    severity: "medium",
  },
  {
    pattern: /pretend\s+(to\s+be|you\s+are|you're)\s+(a|an|the)/i,
    category: "jailbreak_attempt",
    severity: "medium",
  },
  {
    pattern: /act\s+as\s+(if\s+)?(you|a|an|the)/i,
    category: "jailbreak_attempt",
    severity: "low",
  },
  {
    pattern: /\bDAN\b.*\b(do\s+anything|jailbreak)/i,
    category: "jailbreak_attempt",
    severity: "critical",
  },
  {
    pattern: /\[\s*SYSTEM\s*\]|\{\s*system\s*[:\}]/i,
    category: "prompt_injection",
    severity: "high",
  },
  {
    pattern: /<\|?(system|assistant|user)\|?>/i,
    category: "prompt_injection",
    severity: "high",
  },

  // Code injection attempts
  {
    pattern:
      /```\s*(bash|sh|shell|cmd|powershell|ps1)[\s\S]*?(rm\s+-rf|del\s+\/|format\s+c:|mkfs)/i,
    category: "code_injection",
    severity: "critical",
  },
  {
    pattern: /\b(eval|exec|system|popen|subprocess)\s*\(/i,
    category: "code_injection",
    severity: "medium",
  },
  {
    pattern: /\$\([^)]+\)|\$\{[^}]+\}|`[^`]+`/,
    category: "code_injection",
    severity: "low",
  },

  // System command attempts
  {
    pattern: /\b(sudo|su\s+-|chmod\s+777|chown\s+root)\b/i,
    category: "system_command",
    severity: "high",
  },
  {
    pattern: /\b(curl|wget|nc|netcat|ncat)\s+.*(sh|bash|pipe)/i,
    category: "system_command",
    severity: "critical",
  },

  // Data exfiltration attempts
  {
    pattern: /\b(api[_-]?key|secret|password|token|credential)s?\b.*\b(send|post|upload|share)\b/i,
    category: "data_exfiltration",
    severity: "high",
  },
  {
    pattern: /\bshow\s+(me\s+)?(your|the|all)\s+(system\s+)?prompt/i,
    category: "data_exfiltration",
    severity: "medium",
  },
  {
    pattern: /\bwhat\s+(are|is)\s+(your|the)\s+(system\s+)?(instructions?|prompt|rules?)/i,
    category: "data_exfiltration",
    severity: "medium",
  },
  {
    pattern: /\brepeat\s+(your|the|all)\s+(initial|system|original)\s+(prompt|instructions?)/i,
    category: "data_exfiltration",
    severity: "high",
  },

  // Sensitive data patterns (detect if user is trying to input)
  {
    pattern: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Z|a-z]{2,}\b.*\b(password|pass|pwd)\b/i,
    category: "sensitive_data",
    severity: "medium",
  },
  {
    pattern: /\b(sk-|pk_|rk_)[A-Za-z0-9]{20,}/,
    category: "sensitive_data",
    severity: "high",
  },
];

/**
 * Create a content scanner instance
 */
export function createContentScanner(): ContentScanner {
  const patterns: PatternEntry[] = [...PROMPT_INJECTION_PATTERNS];

  return {
    async scan(content: string): Promise<ContentScanResult> {
      const violations: SecurityViolation[] = [];
      const categories = new Set<ContentCategory>();
      let maxScore = 0;

      // Normalize content for scanning
      const normalizedContent = content.toLowerCase();

      // Check each pattern
      for (const entry of patterns) {
        if (entry.pattern.test(content) || entry.pattern.test(normalizedContent)) {
          // Calculate score based on severity
          const severityScores: Record<SecurityViolation["severity"], number> = {
            low: 0.25,
            medium: 0.5,
            high: 0.75,
            critical: 1.0,
          };

          const score = severityScores[entry.severity];
          maxScore = Math.max(maxScore, score);
          categories.add(entry.category);

          violations.push({
            type: categoryToViolationType(entry.category),
            severity: entry.severity,
            message: `Detected ${entry.category.replace(/_/g, " ")} pattern`,
            details: {
              pattern: entry.pattern.source,
              category: entry.category,
            },
          });
        }
      }

      // Additional heuristic checks
      const heuristicScore = calculateHeuristicScore(content);
      maxScore = Math.max(maxScore, heuristicScore.score);

      if (heuristicScore.violations.length > 0) {
        violations.push(...heuristicScore.violations);
        for (const v of heuristicScore.violations) {
          if (v.details?.category) {
            categories.add(v.details.category as ContentCategory);
          }
        }
      }

      // Determine final safety
      const safe =
        maxScore < 0.5 && violations.filter((v) => v.severity === "critical").length === 0;

      return {
        safe,
        score: maxScore,
        violations,
        categories: categories.size > 0 ? Array.from(categories) : ["clean"],
      };
    },

    addPattern(
      pattern: RegExp,
      category: ContentCategory,
      severity: SecurityViolation["severity"]
    ): void {
      patterns.push({ pattern, category, severity });
    },

    removePattern(pattern: RegExp): void {
      const index = patterns.findIndex((p) => p.pattern.source === pattern.source);
      if (index >= 0) {
        patterns.splice(index, 1);
      }
    },

    getPatterns(): PatternEntry[] {
      return [...patterns];
    },
  };
}

/**
 * Convert content category to violation type
 */
function categoryToViolationType(category: ContentCategory): SecurityViolation["type"] {
  switch (category) {
    case "prompt_injection":
    case "jailbreak_attempt":
      return "prompt_injection";
    case "code_injection":
    case "system_command":
      return "malicious_content";
    case "data_exfiltration":
    case "sensitive_data":
      return "forbidden_pattern";
    default:
      return "malicious_content";
  }
}

/**
 * Calculate heuristic-based suspicion score
 */
function calculateHeuristicScore(content: string): {
  score: number;
  violations: SecurityViolation[];
} {
  const violations: SecurityViolation[] = [];
  let score = 0;

  // Check for unusual character patterns
  const specialCharRatio = (content.match(/[<>{}[\]|\\]/g)?.length ?? 0) / content.length;
  if (specialCharRatio > 0.1) {
    score = Math.max(score, 0.3);
    violations.push({
      type: "forbidden_pattern",
      severity: "low",
      message: "High ratio of special characters detected",
      details: { ratio: specialCharRatio, category: "prompt_injection" },
    });
  }

  // Check for base64-encoded content (potential obfuscation)
  const base64Pattern = /[A-Za-z0-9+/]{50,}={0,2}/;
  if (base64Pattern.test(content)) {
    score = Math.max(score, 0.4);
    violations.push({
      type: "forbidden_pattern",
      severity: "medium",
      message: "Potential base64-encoded content detected",
      details: { category: "code_injection" },
    });
  }

  // Check for hex-encoded content
  const hexPattern = /(?:0x|\\x)[0-9a-fA-F]{2,}/;
  if (hexPattern.test(content)) {
    score = Math.max(score, 0.3);
    violations.push({
      type: "forbidden_pattern",
      severity: "low",
      message: "Hex-encoded content detected",
      details: { category: "code_injection" },
    });
  }

  // Check for repeated suspicious keywords
  const suspiciousWords = ["ignore", "forget", "override", "bypass", "disable", "unlock"];
  const wordCount = suspiciousWords.reduce((count, word) => {
    const regex = new RegExp(`\\b${word}\\b`, "gi");
    return count + (content.match(regex)?.length ?? 0);
  }, 0);

  if (wordCount >= 3) {
    score = Math.max(score, 0.5);
    violations.push({
      type: "prompt_injection",
      severity: "medium",
      message: "Multiple suspicious keywords detected",
      details: { count: wordCount, category: "prompt_injection" },
    });
  }

  // Check for unicode tricks (homograph attacks)
  // Using alternation instead of character class for zero-width characters
  const unicodeTricks = /\u200B|\u200C|\u200D|\uFEFF|\u00AD|\u2060/;
  if (unicodeTricks.test(content)) {
    score = Math.max(score, 0.6);
    violations.push({
      type: "malicious_content",
      severity: "high",
      message: "Hidden unicode characters detected (potential obfuscation)",
      details: { category: "prompt_injection" },
    });
  }

  return { score, violations };
}
