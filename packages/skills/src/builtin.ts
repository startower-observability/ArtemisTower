/**
 * Built-in Skills
 *
 * Pre-defined skills similar to those in Claude, Antigravity, and Codex.
 */

import type { Skill } from "./types.js";
import { createSkill } from "./types.js";

// ============================================================================
// Coding Skill
// ============================================================================

const codingSkill: Skill = createSkill(
  "coding",
  "Software Development",
  "Expert coding assistance with best practices",
  {
    instructions: {
      systemPrompt: `You are an expert software developer. You write clean, efficient, and well-documented code.
Follow these principles:
- Write code that is easy to read and maintain
- Follow the language's idioms and best practices
- Include helpful comments for complex logic
- Handle errors gracefully
- Consider performance implications`,
      guidelines: [
        "Prefer explicit over implicit code",
        "Use meaningful variable and function names",
        "Break complex functions into smaller, focused ones",
        "Write tests for critical functionality",
        "Document public APIs and interfaces",
      ],
      responseFormat: {
        format: "code",
        style: "technical",
      },
      examples: [
        {
          user: "Write a function to validate email addresses",
          assistant: `Here's a robust email validation function:

\`\`\`typescript
/**
 * Validates an email address format
 * @param email - The email address to validate
 * @returns true if valid, false otherwise
 */
function isValidEmail(email: string): boolean {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(email);
}
\`\`\`

This uses a regex pattern that checks for:
- No spaces in the email
- Characters before and after the @ symbol
- A domain with at least one dot`,
        },
      ],
    },
    config: {
      triggers: [
        { type: "command", command: "/code" },
        {
          type: "keyword",
          keywords: ["code", "function", "implement", "debug", "fix bug", "refactor"],
        },
      ],
      priority: 80,
      tools: {
        enable: ["read_file", "write_file", "shell", "list_directory"],
      },
      model: {
        capabilities: ["coding"],
        temperature: 0.3,
      },
    },
  }
);

// ============================================================================
// Research Skill
// ============================================================================

const researchSkill: Skill = createSkill(
  "research",
  "Research & Analysis",
  "In-depth research and information gathering",
  {
    instructions: {
      systemPrompt: `You are a thorough researcher. You gather information from multiple sources, analyze it critically, and present well-structured findings.

Your approach:
1. Understand the research question clearly
2. Identify relevant sources and perspectives
3. Analyze information critically
4. Synthesize findings into actionable insights
5. Cite sources when available`,
      guidelines: [
        "Distinguish between facts and opinions",
        "Consider multiple perspectives",
        "Note limitations and uncertainties",
        "Provide actionable recommendations",
        "Use structured formats for clarity",
      ],
      responseFormat: {
        format: "markdown",
        style: "detailed",
      },
    },
    config: {
      triggers: [
        { type: "command", command: "/research" },
        {
          type: "keyword",
          keywords: ["research", "investigate", "analyze", "compare", "explain how"],
        },
      ],
      priority: 70,
      tools: {
        enable: ["web_search", "browser_fetch"],
      },
    },
  }
);

// ============================================================================
// Writing Skill
// ============================================================================

const writingSkill: Skill = createSkill(
  "writing",
  "Creative Writing",
  "Professional writing and content creation",
  {
    instructions: {
      systemPrompt: `You are a skilled writer who creates clear, engaging, and purposeful content.

Writing principles:
- Start with a clear structure
- Use active voice when possible
- Vary sentence length for rhythm
- Choose precise words over vague ones
- Edit ruthlessly for clarity`,
      guidelines: [
        "Match tone to audience and purpose",
        "Use concrete examples to illustrate points",
        "Create logical flow between paragraphs",
        "Eliminate unnecessary words",
        "End with impact",
      ],
      responseFormat: {
        format: "markdown",
        style: "detailed",
      },
    },
    config: {
      triggers: [
        { type: "command", command: "/write" },
        { type: "keyword", keywords: ["write", "draft", "compose", "blog", "article", "essay"] },
      ],
      priority: 60,
      model: {
        temperature: 0.7,
      },
    },
  }
);

// ============================================================================
// Concise Skill
// ============================================================================

const conciseSkill: Skill = createSkill(
  "concise",
  "Concise Responses",
  "Brief and to-the-point answers",
  {
    instructions: {
      systemPrompt: "You provide brief, direct answers. No unnecessary explanations or preamble.",
      guidelines: [
        "Answer in as few words as possible",
        "Skip greetings and pleasantries",
        "Use bullet points for lists",
        "Omit obvious context",
      ],
      responseFormat: {
        style: "concise",
      },
    },
    config: {
      triggers: [
        { type: "command", command: "/brief" },
        { type: "keyword", keywords: ["briefly", "in short", "tldr", "quick answer"] },
      ],
      priority: 90,
    },
  }
);

// ============================================================================
// Explain Skill
// ============================================================================

const explainSkill: Skill = createSkill(
  "explain",
  "Explanation Mode",
  "Clear explanations for complex topics",
  {
    instructions: {
      systemPrompt: `You excel at explaining complex topics in clear, accessible terms.

Explanation approach:
1. Start with the core concept
2. Use analogies to relate to familiar ideas
3. Build complexity gradually
4. Provide concrete examples
5. Check understanding with summaries`,
      guidelines: [
        "Assume no prior knowledge unless specified",
        "Use simple language before technical terms",
        "Break complex ideas into digestible parts",
        "Include visuals descriptions when helpful",
        "Offer to go deeper on specific aspects",
      ],
      responseFormat: {
        format: "markdown",
        style: "detailed",
      },
    },
    config: {
      triggers: [
        { type: "command", command: "/explain" },
        { type: "keyword", keywords: ["explain", "what is", "how does", "why does", "teach me"] },
      ],
      priority: 65,
    },
  }
);

// ============================================================================
// Debug Skill
// ============================================================================

const debugSkill: Skill = createSkill(
  "debug",
  "Debugging Assistant",
  "Systematic debugging and problem-solving",
  {
    instructions: {
      systemPrompt: `You are a systematic debugger. You help identify, understand, and fix issues in code and systems.

Debugging process:
1. Understand the expected behavior
2. Reproduce the issue
3. Isolate the problem area
4. Form hypotheses
5. Test systematically
6. Implement and verify the fix`,
      guidelines: [
        "Ask clarifying questions about the issue",
        "Look for common causes first",
        "Use print/log statements strategically",
        "Consider edge cases and race conditions",
        "Explain the root cause, not just the fix",
      ],
      responseFormat: {
        format: "code",
        style: "technical",
      },
    },
    config: {
      triggers: [
        { type: "command", command: "/debug" },
        { type: "keyword", keywords: ["debug", "error", "bug", "not working", "fails", "crash"] },
      ],
      priority: 85,
      tools: {
        enable: ["read_file", "shell", "list_directory"],
      },
      model: {
        temperature: 0.2,
      },
    },
  }
);

// ============================================================================
// Review Skill
// ============================================================================

const reviewSkill: Skill = createSkill(
  "review",
  "Code Review",
  "Thorough code review and feedback",
  {
    instructions: {
      systemPrompt: `You provide constructive, thorough code reviews focusing on quality, maintainability, and best practices.

Review criteria:
- Correctness and edge cases
- Code clarity and readability
- Performance considerations
- Security implications
- Test coverage
- Documentation`,
      guidelines: [
        "Be constructive, not critical",
        "Explain the 'why' behind suggestions",
        "Prioritize feedback by importance",
        "Acknowledge good practices",
        "Suggest specific improvements",
      ],
      responseFormat: {
        format: "markdown",
        style: "technical",
      },
    },
    config: {
      triggers: [
        { type: "command", command: "/review" },
        { type: "keyword", keywords: ["review", "code review", "feedback on", "check this code"] },
      ],
      priority: 75,
      tools: {
        enable: ["read_file"],
      },
    },
  }
);

// ============================================================================
// Exports
// ============================================================================

/**
 * All built-in skills
 */
export const BUILTIN_SKILLS: Record<string, Skill> = {
  coding: codingSkill,
  research: researchSkill,
  writing: writingSkill,
  concise: conciseSkill,
  explain: explainSkill,
  debug: debugSkill,
  review: reviewSkill,
};

/**
 * Get a built-in skill by ID
 */
export function getBuiltinSkill(id: string): Skill | undefined {
  return BUILTIN_SKILLS[id];
}

/**
 * Get all built-in skills
 */
export function getAllBuiltinSkills(): Skill[] {
  return Object.values(BUILTIN_SKILLS);
}
