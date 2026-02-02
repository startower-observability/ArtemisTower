/**
 * @artemis/skills
 *
 * Skills System for ArtemisTower.
 * Skills are like custom instructions in Claude, Antigravity, and Codex.
 * They define specialized behaviors, prompts, and tool configurations.
 */

// Types
export {
  // Core types
  type Skill,
  type SkillFile,
  type SkillMetadata,
  type SkillInstructions,
  type SkillConfig,
  type SkillTrigger,
  type SkillToolConfig,
  // Runtime types
  type ActiveSkillContext,
  type SkillMatch,
  type SkillExecutionContext,
  type BuiltPrompt,
  // Schemas
  SkillSchema,
  SkillFileSchema,
  SkillMetadataSchema,
  SkillInstructionsSchema,
  SkillConfigSchema,
  SkillTriggerSchema,
  SkillToolConfigSchema,
  // Functions
  validateSkill,
  validateSkillFile,
  createSkill,
  matchSkillTrigger,
  sortSkillsByPriority,
} from "./types.js";

// Loader
export {
  type SkillLoadResult,
  type SkillLoaderEvents,
  type SkillLoaderConfig,
  type SkillLoader,
  createSkillLoader,
  loadBuiltinSkills,
} from "./loader.js";

// Registry
export {
  type SkillRegistryEvents,
  type SkillRegistryConfig,
  type SkillRegistry,
  createSkillRegistry,
  extractCommand,
  combineWithBasePrompt,
  getEffectiveModel,
} from "./registry.js";

// Built-in skills
export { BUILTIN_SKILLS, getBuiltinSkill, getAllBuiltinSkills } from "./builtin.js";
