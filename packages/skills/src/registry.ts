/**
 * Skill Registry
 *
 * Manages skill registration, activation, and prompt building.
 */

import type {
  ActiveSkillContext,
  BuiltPrompt,
  Skill,
  SkillExecutionContext,
  SkillMatch,
} from "./types.js";
import { matchSkillTrigger, sortSkillsByPriority } from "./types.js";

// ============================================================================
// Registry Types
// ============================================================================

/** Registry events */
export interface SkillRegistryEvents {
  onSkillActivated?: (skill: Skill, trigger: string) => void;
  onSkillDeactivated?: (skillId: string) => void;
  onPromptBuilt?: (prompt: BuiltPrompt) => void;
}

/** Registry configuration */
export interface SkillRegistryConfig {
  /** Maximum number of active skills */
  maxActiveSkills?: number;
  /** Default tools to always enable */
  defaultEnabledTools?: string[];
  /** Default tools to always disable */
  defaultDisabledTools?: string[];
}

/** Skill registry interface */
export interface SkillRegistry {
  /** Register a skill */
  register(skill: Skill): void;

  /** Unregister a skill */
  unregister(skillId: string): boolean;

  /** Get a skill by ID */
  get(skillId: string): Skill | undefined;

  /** Get all registered skills */
  getAll(): Skill[];

  /** Find matching skills for an input */
  findMatches(input: string): SkillMatch[];

  /** Activate a skill manually */
  activateSkill(skillId: string, sessionId: string): boolean;

  /** Deactivate a skill */
  deactivateSkill(skillId: string, sessionId: string): boolean;

  /** Get active skills for a session */
  getActiveSkills(sessionId: string): ActiveSkillContext[];

  /** Auto-activate skills based on input */
  autoActivate(input: string, sessionId: string): ActiveSkillContext[];

  /** Build the prompt for a context */
  buildPrompt(context: SkillExecutionContext): BuiltPrompt;

  /** Clear all active skills for a session */
  clearSession(sessionId: string): void;

  /** Set event handlers */
  setHandlers(handlers: SkillRegistryEvents): void;
}

// ============================================================================
// Registry Implementation
// ============================================================================

/**
 * Create a skill registry
 */
export function createSkillRegistry(config: SkillRegistryConfig = {}): SkillRegistry {
  const maxActiveSkills = config.maxActiveSkills ?? 5;
  const defaultEnabledTools = config.defaultEnabledTools ?? [];
  const defaultDisabledTools = config.defaultDisabledTools ?? [];

  const skills = new Map<string, Skill>();
  const sessionSkills = new Map<string, Map<string, ActiveSkillContext>>();
  let handlers: SkillRegistryEvents = {};

  const getSessionSkills = (sessionId: string): Map<string, ActiveSkillContext> => {
    let session = sessionSkills.get(sessionId);
    if (!session) {
      session = new Map();
      sessionSkills.set(sessionId, session);
    }
    return session;
  };

  return {
    register(skill: Skill): void {
      skills.set(skill.metadata.id, skill);
    },

    unregister(skillId: string): boolean {
      return skills.delete(skillId);
    },

    get(skillId: string): Skill | undefined {
      return skills.get(skillId);
    },

    getAll(): Skill[] {
      return Array.from(skills.values());
    },

    findMatches(input: string): SkillMatch[] {
      const matches: SkillMatch[] = [];
      const sortedSkills = sortSkillsByPriority(Array.from(skills.values()));

      for (const skill of sortedSkills) {
        const match = matchSkillTrigger(skill, input);
        if (match) {
          matches.push(match);
        }
      }

      // Sort by score (highest first)
      return matches.sort((a, b) => b.score - a.score);
    },

    activateSkill(skillId: string, sessionId: string): boolean {
      const skill = skills.get(skillId);
      if (!skill) return false;

      const session = getSessionSkills(sessionId);

      // Check max active skills
      if (session.size >= maxActiveSkills && !session.has(skillId)) {
        return false;
      }

      const context: ActiveSkillContext = {
        skill,
        activatedBy: { type: "manual" },
        activatedAt: Date.now(),
      };

      session.set(skillId, context);
      handlers.onSkillActivated?.(skill, "manual");
      return true;
    },

    deactivateSkill(skillId: string, sessionId: string): boolean {
      const session = getSessionSkills(sessionId);
      const deleted = session.delete(skillId);
      if (deleted) {
        handlers.onSkillDeactivated?.(skillId);
      }
      return deleted;
    },

    getActiveSkills(sessionId: string): ActiveSkillContext[] {
      const session = sessionSkills.get(sessionId);
      if (!session) return [];
      return Array.from(session.values());
    },

    autoActivate(input: string, sessionId: string): ActiveSkillContext[] {
      const matches = this.findMatches(input);
      const session = getSessionSkills(sessionId);
      const activated: ActiveSkillContext[] = [];

      for (const match of matches) {
        // Skip if already at max capacity
        if (session.size >= maxActiveSkills) break;

        // Skip if already active
        if (session.has(match.skill.metadata.id)) {
          const existing = session.get(match.skill.metadata.id);
          if (existing) {
            activated.push(existing);
          }
          continue;
        }

        const context: ActiveSkillContext = {
          skill: match.skill,
          activatedBy: match.trigger,
          activatedAt: Date.now(),
        };

        session.set(match.skill.metadata.id, context);
        activated.push(context);
        handlers.onSkillActivated?.(match.skill, match.trigger.type);
      }

      return activated;
    },

    buildPrompt(context: SkillExecutionContext): BuiltPrompt {
      const systemPromptParts: string[] = [];
      const enabledTools = new Set<string>(defaultEnabledTools);
      const disabledTools = new Set<string>(defaultDisabledTools);
      const contributingSkills: string[] = [];
      let modelPreferences: BuiltPrompt["modelPreferences"];

      // Sort active skills by priority
      const sortedContexts = [...context.activeSkills].sort(
        (a, b) => (b.skill.config.priority ?? 50) - (a.skill.config.priority ?? 50)
      );

      for (const activeContext of sortedContexts) {
        const skill = activeContext.skill;
        contributingSkills.push(skill.metadata.id);

        // Build system prompt
        const instructions = skill.instructions;

        if (instructions.systemPrompt) {
          systemPromptParts.push(`## ${skill.metadata.name}\n${instructions.systemPrompt}`);
        }

        if (instructions.context) {
          systemPromptParts.push(`### Context\n${instructions.context}`);
        }

        if (instructions.guidelines && instructions.guidelines.length > 0) {
          const guidelinesText = instructions.guidelines.map((g) => `- ${g}`).join("\n");
          systemPromptParts.push(`### Guidelines\n${guidelinesText}`);
        }

        if (instructions.examples && instructions.examples.length > 0) {
          const examplesText = instructions.examples
            .map((e) => `User: ${e.user}\nAssistant: ${e.assistant}`)
            .join("\n\n");
          systemPromptParts.push(`### Examples\n${examplesText}`);
        }

        // Handle tool configuration
        const toolConfig = skill.config.tools;
        if (toolConfig) {
          if (toolConfig.enable) {
            for (const tool of toolConfig.enable) {
              enabledTools.add(tool);
              disabledTools.delete(tool);
            }
          }
          if (toolConfig.disable) {
            for (const tool of toolConfig.disable) {
              disabledTools.add(tool);
              enabledTools.delete(tool);
            }
          }
        }

        // Handle model preferences (first skill with preferences wins)
        if (!modelPreferences && skill.config.model) {
          modelPreferences = skill.config.model;
        }
      }

      const builtPrompt: BuiltPrompt = {
        systemPrompt: systemPromptParts.join("\n\n"),
        enabledTools: Array.from(enabledTools),
        disabledTools: Array.from(disabledTools),
        contributingSkills,
      };

      if (modelPreferences) {
        builtPrompt.modelPreferences = modelPreferences;
      }

      handlers.onPromptBuilt?.(builtPrompt);
      return builtPrompt;
    },

    clearSession(sessionId: string): void {
      const session = sessionSkills.get(sessionId);
      if (session) {
        for (const skillId of session.keys()) {
          handlers.onSkillDeactivated?.(skillId);
        }
        session.clear();
      }
    },

    setHandlers(newHandlers: SkillRegistryEvents): void {
      handlers = newHandlers;
    },
  };
}

// ============================================================================
// Skill Execution Helpers
// ============================================================================

/**
 * Process user input and extract command if present
 */
export function extractCommand(input: string): { command: string | null; args: string } {
  const match = input.match(/^(\/[a-z][a-z0-9-]*)\s*(.*)/i);
  if (match?.[1] && match[2] !== undefined) {
    return { command: match[1], args: match[2] };
  }
  if (match?.[1]) {
    return { command: match[1], args: "" };
  }
  return { command: null, args: input };
}

/**
 * Combine skill instructions with base system prompt
 */
export function combineWithBasePrompt(basePrompt: string, skillPrompt: BuiltPrompt): string {
  if (!skillPrompt.systemPrompt) {
    return basePrompt;
  }

  return `${basePrompt}

---

# Active Skills

${skillPrompt.systemPrompt}`;
}

/**
 * Get the effective model for execution
 */
export function getEffectiveModel(
  defaultModel: string,
  preferences?: BuiltPrompt["modelPreferences"]
): { model: string; temperature?: number; maxTokens?: number } {
  const result: { model: string; temperature?: number; maxTokens?: number } = {
    model: preferences?.preferred ?? defaultModel,
  };

  if (preferences?.temperature !== undefined) {
    result.temperature = preferences.temperature;
  }

  if (preferences?.maxTokens !== undefined) {
    result.maxTokens = preferences.maxTokens;
  }

  return result;
}
