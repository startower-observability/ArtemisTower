/**
 * Rolling Summarization
 *
 * Automatically summarizes old conversation history to reduce context size
 * while preserving key information. Uses a sliding window approach:
 *
 * 1. Keep recent N messages in full
 * 2. Summarize older messages into progressively shorter summaries
 * 3. Store summaries for retrieval without LLM call
 *
 * This helps maintain context in long conversations without hitting token limits.
 */

import type { LLMMessage } from "@artemis/core";
import { entryToMessage, estimateTokens } from "./types.js";
import type { WorkingMemory } from "./working.js";

export interface RollingSummarizerOptions {
  /**
   * Maximum number of messages to keep in full before summarizing
   * Default: 20
   */
  recentMessagesLimit: number;

  /**
   * Token limit that triggers summarization
   * When total tokens exceed this, older messages are summarized
   * Default: 4000
   */
  tokenThreshold: number;

  /**
   * Target token count after summarization
   * Default: 2000
   */
  targetTokens: number;

  /**
   * Function to generate summaries using LLM
   * If not provided, a simple extractive summary is used
   */
  summarize?: ((messages: LLMMessage[]) => Promise<string>) | undefined;
}

export interface SummarizationResult {
  /** Whether summarization was performed */
  summarized: boolean;
  /** Number of messages that were summarized */
  messagesSummarized: number;
  /** Tokens before summarization */
  tokensBefore: number;
  /** Tokens after summarization */
  tokensAfter: number;
  /** The generated summary (if any) */
  summary?: string;
}

export interface RollingSummarizer {
  /**
   * Check if a session needs summarization and perform it if needed
   * @param sessionId Session to check
   * @returns Result of summarization attempt
   */
  summarizeIfNeeded(sessionId: string): Promise<SummarizationResult>;

  /**
   * Force summarization of old messages
   * @param sessionId Session to summarize
   * @param keepRecent Number of recent messages to keep
   * @returns Result of summarization
   */
  summarize(sessionId: string, keepRecent?: number): Promise<SummarizationResult>;

  /**
   * Get context with summary prepended
   * Returns recent messages with any existing summary as the first message
   * @param sessionId Session to get context for
   * @param maxTokens Maximum tokens for context
   */
  getContextWithSummary(sessionId: string, maxTokens?: number): Promise<LLMMessage[]>;

  /**
   * Get statistics about a session's memory usage
   */
  getStats(sessionId: string): Promise<{
    totalMessages: number;
    totalTokens: number;
    hasSummary: boolean;
    summaryTokens: number;
  }>;
}

/**
 * Default extractive summarizer (no LLM required)
 * Extracts key information from messages without LLM
 */
function createExtractiveSum(messages: LLMMessage[]): string {
  if (messages.length === 0) return "";

  const keyPoints: string[] = [];

  // Track topics and important info
  const userQuestions: string[] = [];
  const assistantActions: string[] = [];
  const toolUsages: string[] = [];

  for (const msg of messages) {
    const content = msg.content.trim();

    if (msg.role === "user") {
      // Extract user questions/requests (first line or sentences ending with ?)
      const firstLine = content.split("\n")[0]?.slice(0, 200) ?? "";
      if (firstLine.includes("?") || firstLine.length < 100) {
        userQuestions.push(firstLine);
      }
    } else if (msg.role === "assistant") {
      // Extract key assistant responses (first sentence)
      const firstSentence = content.match(/^[^.!?]+[.!?]/)?.[0] ?? "";
      if (firstSentence && firstSentence.length > 20 && firstSentence.length < 200) {
        assistantActions.push(firstSentence);
      }
    } else if (msg.role === "tool") {
      // Track tool usage
      const toolName = msg.name ?? "unknown tool";
      if (!toolUsages.includes(toolName)) {
        toolUsages.push(toolName);
      }
    }
  }

  // Build summary
  if (userQuestions.length > 0) {
    keyPoints.push(`User discussed: ${userQuestions.slice(0, 5).join("; ")}`);
  }

  if (assistantActions.length > 0) {
    keyPoints.push(`Assistant provided: ${assistantActions.slice(0, 5).join("; ")}`);
  }

  if (toolUsages.length > 0) {
    keyPoints.push(`Tools used: ${toolUsages.join(", ")}`);
  }

  if (keyPoints.length === 0) {
    return `[Summary of ${messages.length} previous messages]`;
  }

  return `[Previous conversation summary]\n${keyPoints.join("\n")}`;
}

/**
 * Create a rolling summarizer
 */
export function createRollingSummarizer(
  working: WorkingMemory,
  options: Partial<RollingSummarizerOptions> = {}
): RollingSummarizer {
  const config: RollingSummarizerOptions = {
    recentMessagesLimit: options.recentMessagesLimit ?? 20,
    tokenThreshold: options.tokenThreshold ?? 4000,
    targetTokens: options.targetTokens ?? 2000,
    summarize: options.summarize,
  };

  async function generateSummary(messages: LLMMessage[]): Promise<string> {
    if (config.summarize) {
      return config.summarize(messages);
    }
    return createExtractiveSum(messages);
  }

  return {
    async summarizeIfNeeded(sessionId: string): Promise<SummarizationResult> {
      const entries = await working.loadSessionEntries(sessionId);

      if (entries.length <= config.recentMessagesLimit) {
        return {
          summarized: false,
          messagesSummarized: 0,
          tokensBefore: entries.reduce((sum, e) => sum + e.tokenCount, 0),
          tokensAfter: entries.reduce((sum, e) => sum + e.tokenCount, 0),
        };
      }

      const totalTokens = entries.reduce((sum, e) => sum + e.tokenCount, 0);

      if (totalTokens < config.tokenThreshold) {
        return {
          summarized: false,
          messagesSummarized: 0,
          tokensBefore: totalTokens,
          tokensAfter: totalTokens,
        };
      }

      return this.summarize(sessionId);
    },

    async summarize(sessionId: string, keepRecent?: number): Promise<SummarizationResult> {
      const recentLimit = keepRecent ?? config.recentMessagesLimit;
      const entries = await working.loadSessionEntries(sessionId);

      if (entries.length <= recentLimit) {
        const totalTokens = entries.reduce((sum, e) => sum + e.tokenCount, 0);
        return {
          summarized: false,
          messagesSummarized: 0,
          tokensBefore: totalTokens,
          tokensAfter: totalTokens,
        };
      }

      const tokensBefore = entries.reduce((sum, e) => sum + e.tokenCount, 0);

      // Split into old (to summarize) and recent (to keep)
      const oldEntries = entries.slice(0, -recentLimit);
      const recentEntries = entries.slice(-recentLimit);

      // Get existing summary if any
      const existingSummary = await working.getSummary(sessionId);

      // Convert old entries to messages for summarization
      const oldMessages = oldEntries.map((e) => entryToMessage(e));

      // Generate summary of old messages
      let newSummary: string;
      if (existingSummary) {
        // Combine existing summary with new content to summarize
        const combinedMessages: LLMMessage[] = [
          { role: "system", content: `Previous summary: ${existingSummary}` },
          ...oldMessages,
        ];
        newSummary = await generateSummary(combinedMessages);
      } else {
        newSummary = await generateSummary(oldMessages);
      }

      // Store the new summary
      await working.setSummary(sessionId, newSummary);

      // Calculate new token count
      const summaryTokens = estimateTokens(newSummary);
      const recentTokens = recentEntries.reduce((sum, e) => sum + e.tokenCount, 0);
      const tokensAfter = summaryTokens + recentTokens;

      return {
        summarized: true,
        messagesSummarized: oldEntries.length,
        tokensBefore,
        tokensAfter,
        summary: newSummary,
      };
    },

    async getContextWithSummary(sessionId: string, maxTokens = 8000): Promise<LLMMessage[]> {
      const entries = await working.loadSessionEntries(sessionId);
      const summary = await working.getSummary(sessionId);

      const result: LLMMessage[] = [];
      let tokenCount = 0;

      // Add summary first if exists
      if (summary) {
        const summaryTokens = estimateTokens(summary);
        if (summaryTokens < maxTokens) {
          result.push({
            role: "system",
            content: summary,
          });
          tokenCount += summaryTokens;
        }
      }

      // Add recent messages, starting from most recent
      for (let i = entries.length - 1; i >= 0; i--) {
        const entry = entries[i];
        if (!entry) continue;

        if (tokenCount + entry.tokenCount > maxTokens) {
          break;
        }

        result.unshift(entryToMessage(entry));
        tokenCount += entry.tokenCount;
      }

      // If we have a summary, it should be first, then messages
      if (summary && result.length > 1) {
        const summaryMsg = result.shift();
        if (summaryMsg) {
          result.unshift(summaryMsg);
        }
      }

      return result;
    },

    async getStats(sessionId: string): Promise<{
      totalMessages: number;
      totalTokens: number;
      hasSummary: boolean;
      summaryTokens: number;
    }> {
      const entries = await working.loadSessionEntries(sessionId);
      const summary = await working.getSummary(sessionId);

      return {
        totalMessages: entries.length,
        totalTokens: entries.reduce((sum, e) => sum + e.tokenCount, 0),
        hasSummary: !!summary,
        summaryTokens: summary ? estimateTokens(summary) : 0,
      };
    },
  };
}

/**
 * Create a summarizer that uses an LLM for better summaries
 */
export function createLLMSummarizer(
  generateFn: (prompt: string) => Promise<string>
): (messages: LLMMessage[]) => Promise<string> {
  return async (messages: LLMMessage[]): Promise<string> => {
    if (messages.length === 0) {
      return "";
    }

    // Build a prompt for the LLM
    const conversationText = messages
      .map((m) => {
        const role = m.role === "user" ? "User" : m.role === "assistant" ? "Assistant" : m.role;
        return `${role}: ${m.content.slice(0, 500)}`;
      })
      .join("\n\n");

    const prompt = `Please summarize the following conversation, preserving key information, decisions made, and any important context that would be needed to continue the conversation:

${conversationText}

Provide a concise summary (2-4 paragraphs) that captures the main points:`;

    try {
      const summary = await generateFn(prompt);
      return `[Conversation Summary]\n${summary}`;
    } catch {
      // Fall back to extractive if LLM fails
      return createExtractiveSum(messages);
    }
  };
}
