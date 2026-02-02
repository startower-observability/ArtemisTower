/**
 * STT (Speech-to-Text) Module
 *
 * Unified interface for multiple STT providers.
 */

import type { MediaConfig, STTOptions, STTProvider, STTResult } from "../types.js";
import { type DeepgramSTTProvider, createDeepgramSTT } from "./deepgram.js";
import { type GoogleSTTProvider, createGoogleSTT } from "./google.js";
import { type OpenAISTTProvider, createOpenAISTT } from "./openai.js";

export { createOpenAISTT, type OpenAISTTProvider } from "./openai.js";
export { createDeepgramSTT, type DeepgramSTTProvider } from "./deepgram.js";
export { createGoogleSTT, type GoogleSTTProvider } from "./google.js";

type AnySTTProvider = OpenAISTTProvider | DeepgramSTTProvider | GoogleSTTProvider;

/** Unified STT service */
export interface STTService {
  /** Transcribe audio using configured provider */
  transcribe(audio: Buffer | string, options?: Partial<STTOptions>): Promise<STTResult>;

  /** Get a specific provider */
  getProvider(provider: STTProvider): AnySTTProvider | null;

  /** List available providers */
  getAvailableProviders(): STTProvider[];

  /** Check if any provider is configured */
  isConfigured(): boolean;
}

/**
 * Create a unified STT service
 */
export function createSTTService(config: MediaConfig): STTService {
  // Initialize providers
  const providers: Partial<Record<STTProvider, AnySTTProvider>> = {};

  if (config.openai?.apiKey) {
    providers.openai = createOpenAISTT(config.openai);
  }

  if (config.deepgram?.apiKey) {
    providers.deepgram = createDeepgramSTT(config.deepgram);
  }

  if (config.google?.apiKey || config.google?.credentials) {
    providers.google = createGoogleSTT(config.google);
  }

  return {
    async transcribe(audio: Buffer | string, options?: Partial<STTOptions>): Promise<STTResult> {
      const providerName = options?.provider ?? "openai";
      const provider = providers[providerName];

      if (!provider) {
        // Try fallback to any available provider
        const available = Object.keys(providers) as STTProvider[];
        if (available.length === 0) {
          return { success: false, error: "No STT provider configured" };
        }

        const fallbackName = available[0];
        if (!fallbackName) {
          return { success: false, error: "No STT provider configured" };
        }
        const fallback = providers[fallbackName];
        if (!fallback) {
          return { success: false, error: "No STT provider configured" };
        }

        return fallback.transcribe(audio, { ...options, provider: fallbackName });
      }

      return provider.transcribe(audio, options);
    },

    getProvider(provider: STTProvider): AnySTTProvider | null {
      return providers[provider] ?? null;
    },

    getAvailableProviders(): STTProvider[] {
      return Object.keys(providers) as STTProvider[];
    },

    isConfigured(): boolean {
      return Object.keys(providers).length > 0;
    },
  };
}
