/**
 * Skill Types
 *
 * Types and schemas for the Skills System.
 * Skills are similar to custom instructions in Claude, Antigravity, and Codex.
 * They define specialized behaviors, prompts, and tool configurations for specific tasks.
 */

import { z } from "zod";

// ============================================================================
// Skill Definition Types
// ============================================================================

/**
 * Skill trigger - when should this skill be activated
 */
export type SkillTrigger =
  | { type: "always" } // Always active
  | { type: "keyword"; keywords: string[] } // Activate on keywords
  | { type: "pattern"; pattern: string } // Regex pattern match
  | { type: "command"; command: string } // Slash command (e.g., /code)
  | { type: "manual" }; // Only when explicitly activated

/**
 * Tool configuration for a skill
 */
export interface SkillToolConfig {
  /** Tool name */
  name: string;
  /** Whether this tool is enabled for this skill */
  enabled: boolean;
  /** Override default parameters */
  defaults?: Record<string, unknown>;
  /** Description override */
  description?: string;
}

/**
 * Skill metadata
 */
export interface SkillMetadata {
  /** Skill unique identifier */
  id: string;
  /** Human-readable name */
  name: string;
  /** Description of what this skill does */
  description: string;
  /** Version (semver) */
  version: string;
  /** Author */
  author?: string;
  /** Tags for categorization */
  tags?: string[];
  /** Icon (emoji or URL) */
  icon?: string;
}

/**
 * Skill instructions - the core of the skill
 */
export interface SkillInstructions {
  /** System prompt to prepend */
  systemPrompt?: string;
  /** Additional context to include */
  context?: string;
  /** Behavioral guidelines */
  guidelines?: string[];
  /** Response format preferences */
  responseFormat?: {
    style?: "concise" | "detailed" | "technical" | "casual";
    format?: "markdown" | "plain" | "code" | "json";
    language?: string; // For code, preferred language
  };
  /** Example interactions */
  examples?: Array<{
    user: string;
    assistant: string;
  }>;
}

/**
 * Skill configuration
 */
export interface SkillConfig {
  /** When to activate this skill */
  triggers: SkillTrigger[];
  /** Priority (higher = checked first) */
  priority?: number;
  /** Tools configuration */
  tools?: {
    /** Tools to enable */
    enable?: string[];
    /** Tools to disable */
    disable?: string[];
    /** Detailed tool configs */
    configs?: SkillToolConfig[];
  };
  /** Model preferences */
  model?: {
    /** Preferred model */
    preferred?: string;
    /** Required capabilities */
    capabilities?: string[];
    /** Temperature override */
    temperature?: number;
    /** Max tokens override */
    maxTokens?: number;
  };
  /** Context window settings */
  context?: {
    /** Include conversation history */
    includeHistory?: boolean;
    /** Max history messages */
    maxHistoryMessages?: number;
    /** Include memory */
    includeMemory?: boolean;
  };
}

/**
 * Complete skill definition
 */
export interface Skill {
  /** Metadata */
  metadata: SkillMetadata;
  /** Instructions */
  instructions: SkillInstructions;
  /** Configuration */
  config: SkillConfig;
}

/**
 * Skill file format (JSON/YAML)
 */
export interface SkillFile extends Skill {
  /** Schema version for forward compatibility */
  $schema?: string;
}

// ============================================================================
// Runtime Types
// ============================================================================

/**
 * Active skill context - what's currently being used
 */
export interface ActiveSkillContext {
  /** The skill being used */
  skill: Skill;
  /** Activation reason */
  activatedBy: SkillTrigger;
  /** Activation timestamp */
  activatedAt: number;
  /** Session-specific data */
  sessionData?: Record<string, unknown>;
}

/**
 * Skill match result
 */
export interface SkillMatch {
  skill: Skill;
  trigger: SkillTrigger;
  score: number; // 0-1, higher is better match
  matchedText?: string;
}

/**
 * Skill execution context
 */
export interface SkillExecutionContext {
  /** User message */
  userMessage: string;
  /** Conversation history */
  history?: Array<{ role: "user" | "assistant"; content: string }>;
  /** Active skills */
  activeSkills: ActiveSkillContext[];
  /** Session ID */
  sessionId: string;
}

/**
 * Built system prompt from skills
 */
export interface BuiltPrompt {
  /** Combined system prompt */
  systemPrompt: string;
  /** Tools to enable */
  enabledTools: string[];
  /** Tools to disable */
  disabledTools: string[];
  /** Model preferences */
  modelPreferences?: SkillConfig["model"];
  /** Active skills that contributed */
  contributingSkills: string[];
}

// ============================================================================
// Zod Schemas for Validation
// ============================================================================

export const SkillTriggerSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("always") }),
  z.object({ type: z.literal("keyword"), keywords: z.array(z.string().min(1)) }),
  z.object({ type: z.literal("pattern"), pattern: z.string().min(1) }),
  z.object({ type: z.literal("command"), command: z.string().regex(/^\/[a-z][a-z0-9-]*$/i) }),
  z.object({ type: z.literal("manual") }),
]);

export const SkillToolConfigSchema = z.object({
  name: z.string().min(1),
  enabled: z.boolean(),
  defaults: z.record(z.string(), z.unknown()).optional(),
  description: z.string().optional(),
});

export const SkillMetadataSchema = z.object({
  id: z.string().regex(/^[a-z][a-z0-9-]*$/i, "ID must be alphanumeric with hyphens"),
  name: z.string().min(1).max(100),
  description: z.string().min(1).max(500),
  version: z.string().regex(/^\d+\.\d+\.\d+$/, "Version must be semver format"),
  author: z.string().optional(),
  tags: z.array(z.string()).optional(),
  icon: z.string().optional(),
});

export const SkillInstructionsSchema = z.object({
  systemPrompt: z.string().optional(),
  context: z.string().optional(),
  guidelines: z.array(z.string()).optional(),
  responseFormat: z
    .object({
      style: z.enum(["concise", "detailed", "technical", "casual"]).optional(),
      format: z.enum(["markdown", "plain", "code", "json"]).optional(),
      language: z.string().optional(),
    })
    .optional(),
  examples: z
    .array(
      z.object({
        user: z.string(),
        assistant: z.string(),
      })
    )
    .optional(),
});

export const SkillConfigSchema = z.object({
  triggers: z.array(SkillTriggerSchema).min(1),
  priority: z.number().int().min(0).max(100).optional(),
  tools: z
    .object({
      enable: z.array(z.string()).optional(),
      disable: z.array(z.string()).optional(),
      configs: z.array(SkillToolConfigSchema).optional(),
    })
    .optional(),
  model: z
    .object({
      preferred: z.string().optional(),
      capabilities: z.array(z.string()).optional(),
      temperature: z.number().min(0).max(2).optional(),
      maxTokens: z.number().int().positive().optional(),
    })
    .optional(),
  context: z
    .object({
      includeHistory: z.boolean().optional(),
      maxHistoryMessages: z.number().int().positive().optional(),
      includeMemory: z.boolean().optional(),
    })
    .optional(),
});

export const SkillSchema = z.object({
  metadata: SkillMetadataSchema,
  instructions: SkillInstructionsSchema,
  config: SkillConfigSchema,
});

export const SkillFileSchema = SkillSchema.extend({
  $schema: z.string().optional(),
});

// ============================================================================
// Validation Functions
// ============================================================================

/**
 * Validate a skill definition
 */
export function validateSkill(
  data: unknown
): { valid: true; skill: Skill } | { valid: false; errors: string[] } {
  const result = SkillSchema.safeParse(data);
  if (result.success) {
    return { valid: true, skill: result.data as Skill };
  }
  const zodError = result.error;
  const issues =
    "issues" in zodError
      ? (zodError.issues as Array<{ path: (string | number)[]; message: string }>)
      : [];
  return {
    valid: false,
    errors: issues.map((e) => `${e.path.join(".")}: ${e.message}`),
  };
}

/**
 * Validate a skill file
 */
export function validateSkillFile(
  data: unknown
): { valid: true; skill: SkillFile } | { valid: false; errors: string[] } {
  const result = SkillFileSchema.safeParse(data);
  if (result.success) {
    return { valid: true, skill: result.data as SkillFile };
  }
  const zodError = result.error;
  const issues =
    "issues" in zodError
      ? (zodError.issues as Array<{ path: (string | number)[]; message: string }>)
      : [];
  return {
    valid: false,
    errors: issues.map((e) => `${e.path.join(".")}: ${e.message}`),
  };
}

// ============================================================================
// Helper Functions
// ============================================================================

/**
 * Create a default skill structure
 */
export function createSkill(
  id: string,
  name: string,
  description: string,
  options: Partial<Omit<Skill, "metadata">> = {}
): Skill {
  return {
    metadata: {
      id,
      name,
      description,
      version: "1.0.0",
    },
    instructions: options.instructions ?? {},
    config: options.config ?? {
      triggers: [{ type: "manual" }],
    },
  };
}

/**
 * Check if a skill matches a given input
 */
export function matchSkillTrigger(skill: Skill, input: string): SkillMatch | null {
  for (const trigger of skill.config.triggers) {
    switch (trigger.type) {
      case "always":
        return { skill, trigger, score: 0.5 };

      case "keyword": {
        const lowerInput = input.toLowerCase();
        for (const keyword of trigger.keywords) {
          if (lowerInput.includes(keyword.toLowerCase())) {
            return { skill, trigger, score: 0.8, matchedText: keyword };
          }
        }
        break;
      }

      case "pattern": {
        try {
          const regex = new RegExp(trigger.pattern, "i");
          const match = input.match(regex);
          if (match) {
            return { skill, trigger, score: 0.9, matchedText: match[0] };
          }
        } catch {
          // Invalid regex, skip
        }
        break;
      }

      case "command": {
        if (input.startsWith(`${trigger.command} `) || input === trigger.command) {
          return { skill, trigger, score: 1.0, matchedText: trigger.command };
        }
        break;
      }

      case "manual":
        // Manual triggers don't auto-match
        break;
    }
  }

  return null;
}

/**
 * Sort skills by priority
 */
export function sortSkillsByPriority(skills: Skill[]): Skill[] {
  return [...skills].sort((a, b) => (b.config.priority ?? 50) - (a.config.priority ?? 50));
}
