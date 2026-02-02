/**
 * Skill Loader
 *
 * Loads skills from files (JSON/YAML) with hot-reload support.
 */

import { type FSWatcher, watch } from "node:fs";
import type { Skill } from "./types.js";
import { validateSkillFile } from "./types.js";

// ============================================================================
// Loader Types
// ============================================================================

/** Skill loading result */
export interface SkillLoadResult {
  success: boolean;
  skill?: Skill;
  filePath: string;
  errors?: string[];
}

/** Loader events */
export interface SkillLoaderEvents {
  onSkillLoaded?: (skill: Skill, filePath: string) => void;
  onSkillUnloaded?: (skillId: string, filePath: string) => void;
  onSkillUpdated?: (skill: Skill, filePath: string) => void;
  onError?: (error: Error, filePath?: string) => void;
}

/** Loader configuration */
export interface SkillLoaderConfig {
  /** Directories to watch for skill files */
  skillDirs: string[];
  /** File patterns to match (default: ["*.skill.json", "*.skill.yaml"]) */
  patterns?: string[];
  /** Enable hot-reload watching */
  watch?: boolean;
  /** Debounce time for file changes (ms) */
  debounceMs?: number;
}

/** Skill loader interface */
export interface SkillLoader {
  /** Load all skills from configured directories */
  loadAll(): Promise<SkillLoadResult[]>;

  /** Load a single skill file */
  loadFile(filePath: string): Promise<SkillLoadResult>;

  /** Reload a skill file */
  reloadFile(filePath: string): Promise<SkillLoadResult>;

  /** Unload a skill */
  unloadSkill(skillId: string): boolean;

  /** Get all loaded skills */
  getSkills(): Skill[];

  /** Get a skill by ID */
  getSkill(skillId: string): Skill | undefined;

  /** Start watching for changes */
  startWatching(): void;

  /** Stop watching for changes */
  stopWatching(): void;

  /** Set event handlers */
  setHandlers(handlers: SkillLoaderEvents): void;

  /** Dispose resources */
  dispose(): void;
}

// ============================================================================
// File Utilities
// ============================================================================

/**
 * Check if a file matches the skill file patterns
 */
function matchesPattern(filePath: string, patterns: string[]): boolean {
  const fileName = filePath.split(/[/\\]/).pop() ?? "";
  return patterns.some((pattern) => {
    // Convert glob pattern to regex
    const escaped = pattern.replace(/\./g, "\\.").replace(/\*/g, ".*");
    const regex = new RegExp(`^${escaped}$`, "i");
    return regex.test(fileName);
  });
}

/**
 * Parse a skill file (JSON or YAML)
 */
async function parseSkillFile(filePath: string): Promise<unknown> {
  const file = Bun.file(filePath);
  const content = await file.text();

  if (filePath.endsWith(".json")) {
    return JSON.parse(content);
  }

  // For YAML, we'll use a simple parser (no external dependency)
  // This handles basic YAML but not all features
  if (filePath.endsWith(".yaml") || filePath.endsWith(".yml")) {
    // Basic YAML to JSON conversion for simple cases
    // For full YAML support, users should use JSON or add yaml dependency
    try {
      // Try parsing as JSON first (YAML is a superset)
      return JSON.parse(content);
    } catch {
      // Return null for unsupported YAML (would need yaml package)
      throw new Error(
        "YAML parsing requires the 'yaml' package. Please use JSON format or install yaml."
      );
    }
  }

  throw new Error(`Unsupported file format: ${filePath}`);
}

/**
 * List skill files in a directory
 */
async function listSkillFiles(dir: string, patterns: string[]): Promise<string[]> {
  const files: string[] = [];

  try {
    const glob = new Bun.Glob("**/*");
    for await (const entry of glob.scan({ cwd: dir, onlyFiles: true })) {
      const fullPath = `${dir}/${entry}`;
      if (matchesPattern(entry, patterns)) {
        files.push(fullPath);
      }
    }
  } catch (error) {
    // Directory doesn't exist or can't be read
  }

  return files;
}

// ============================================================================
// Loader Implementation
// ============================================================================

/**
 * Create a skill loader
 */
export function createSkillLoader(config: SkillLoaderConfig): SkillLoader {
  const patterns = config.patterns ?? ["*.skill.json", "*.skill.yaml", "*.skill.yml"];
  const debounceMs = config.debounceMs ?? 300;

  const skills = new Map<string, Skill>();
  const fileToSkill = new Map<string, string>(); // filePath -> skillId
  let handlers: SkillLoaderEvents = {};
  let watchers: FSWatcher[] = [];
  const debounceTimers = new Map<string, ReturnType<typeof setTimeout>>();

  const loadSkillFromFile = async (filePath: string): Promise<SkillLoadResult> => {
    try {
      const data = await parseSkillFile(filePath);
      const validation = validateSkillFile(data);

      if (!validation.valid) {
        return {
          success: false,
          filePath,
          errors: validation.errors,
        };
      }

      const skill = validation.skill as Skill;
      return {
        success: true,
        skill,
        filePath,
      };
    } catch (error) {
      return {
        success: false,
        filePath,
        errors: [error instanceof Error ? error.message : String(error)],
      };
    }
  };

  const handleFileChange = (filePath: string) => {
    // Debounce file changes
    const existing = debounceTimers.get(filePath);
    if (existing) {
      clearTimeout(existing);
    }

    debounceTimers.set(
      filePath,
      setTimeout(async () => {
        debounceTimers.delete(filePath);

        try {
          const exists = await Bun.file(filePath).exists();
          if (!exists) {
            // File was deleted
            const skillId = fileToSkill.get(filePath);
            if (skillId) {
              skills.delete(skillId);
              fileToSkill.delete(filePath);
              handlers.onSkillUnloaded?.(skillId, filePath);
            }
            return;
          }

          // File was created or modified
          const result = await loadSkillFromFile(filePath);
          if (result.success && result.skill) {
            const oldSkillId = fileToSkill.get(filePath);
            const isUpdate = oldSkillId !== undefined;

            // Remove old skill if ID changed
            if (oldSkillId && oldSkillId !== result.skill.metadata.id) {
              skills.delete(oldSkillId);
            }

            skills.set(result.skill.metadata.id, result.skill);
            fileToSkill.set(filePath, result.skill.metadata.id);

            if (isUpdate) {
              handlers.onSkillUpdated?.(result.skill, filePath);
            } else {
              handlers.onSkillLoaded?.(result.skill, filePath);
            }
          } else if (result.errors) {
            handlers.onError?.(new Error(result.errors.join("; ")), filePath);
          }
        } catch (error) {
          handlers.onError?.(error instanceof Error ? error : new Error(String(error)), filePath);
        }
      }, debounceMs)
    );
  };

  return {
    async loadAll(): Promise<SkillLoadResult[]> {
      const results: SkillLoadResult[] = [];

      for (const dir of config.skillDirs) {
        const files = await listSkillFiles(dir, patterns);
        for (const filePath of files) {
          const result = await loadSkillFromFile(filePath);
          results.push(result);

          if (result.success && result.skill) {
            skills.set(result.skill.metadata.id, result.skill);
            fileToSkill.set(filePath, result.skill.metadata.id);
            handlers.onSkillLoaded?.(result.skill, filePath);
          } else if (result.errors) {
            handlers.onError?.(new Error(result.errors.join("; ")), filePath);
          }
        }
      }

      return results;
    },

    async loadFile(filePath: string): Promise<SkillLoadResult> {
      const result = await loadSkillFromFile(filePath);

      if (result.success && result.skill) {
        skills.set(result.skill.metadata.id, result.skill);
        fileToSkill.set(filePath, result.skill.metadata.id);
        handlers.onSkillLoaded?.(result.skill, filePath);
      }

      return result;
    },

    async reloadFile(filePath: string): Promise<SkillLoadResult> {
      const result = await loadSkillFromFile(filePath);

      if (result.success && result.skill) {
        const oldSkillId = fileToSkill.get(filePath);
        if (oldSkillId && oldSkillId !== result.skill.metadata.id) {
          skills.delete(oldSkillId);
        }

        skills.set(result.skill.metadata.id, result.skill);
        fileToSkill.set(filePath, result.skill.metadata.id);
        handlers.onSkillUpdated?.(result.skill, filePath);
      }

      return result;
    },

    unloadSkill(skillId: string): boolean {
      const deleted = skills.delete(skillId);
      if (deleted) {
        // Remove from file mapping
        for (const [filePath, id] of fileToSkill) {
          if (id === skillId) {
            fileToSkill.delete(filePath);
            handlers.onSkillUnloaded?.(skillId, filePath);
            break;
          }
        }
      }
      return deleted;
    },

    getSkills(): Skill[] {
      return Array.from(skills.values());
    },

    getSkill(skillId: string): Skill | undefined {
      return skills.get(skillId);
    },

    startWatching(): void {
      if (!config.watch) return;

      for (const dir of config.skillDirs) {
        try {
          const watcher = watch(dir, { recursive: true }, (_eventType, filename) => {
            if (filename && matchesPattern(filename, patterns)) {
              const filePath = `${dir}/${filename}`;
              handleFileChange(filePath);
            }
          });
          watchers.push(watcher);
        } catch {
          // Directory doesn't exist
        }
      }
    },

    stopWatching(): void {
      for (const watcher of watchers) {
        watcher.close();
      }
      watchers = [];

      // Clear pending debounce timers
      for (const timer of debounceTimers.values()) {
        clearTimeout(timer);
      }
      debounceTimers.clear();
    },

    setHandlers(newHandlers: SkillLoaderEvents): void {
      handlers = newHandlers;
    },

    dispose(): void {
      this.stopWatching();
      skills.clear();
      fileToSkill.clear();
    },
  };
}

// ============================================================================
// Built-in Skills Loader
// ============================================================================

/**
 * Load built-in skills from the package
 */
export async function loadBuiltinSkills(builtinDir: string): Promise<Skill[]> {
  const loader = createSkillLoader({
    skillDirs: [builtinDir],
    watch: false,
  });

  const results = await loader.loadAll();
  const skills = results.filter((r) => r.success && r.skill).map((r) => r.skill as Skill);

  loader.dispose();
  return skills;
}
