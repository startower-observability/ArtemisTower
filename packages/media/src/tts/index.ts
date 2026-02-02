/**
 * TTS (Text-to-Speech) Module
 *
 * Unified interface for multiple TTS providers.
 */

import type { MediaConfig, TTSOptions, TTSProvider, TTSResult, VoiceConfig } from "../types.js";
import { type ElevenLabsTTSProvider, createElevenLabsTTS } from "./elevenlabs.js";
import { type GoogleTTSProvider, createGoogleTTS } from "./google.js";
import { type OpenAITTSProvider, createOpenAITTS } from "./openai.js";

export { createOpenAITTS, type OpenAITTSProvider } from "./openai.js";
export {
  createElevenLabsTTS,
  type ElevenLabsTTSProvider,
  ELEVENLABS_DEFAULT_VOICES,
} from "./elevenlabs.js";
export { createGoogleTTS, type GoogleTTSProvider, GOOGLE_TTS_VOICES } from "./google.js";

type AnyTTSProvider = OpenAITTSProvider | ElevenLabsTTSProvider | GoogleTTSProvider;

/** Unified TTS service */
export interface TTSService {
  /** Synthesize speech from text using configured provider */
  synthesize(text: string, options?: Partial<TTSOptions>): Promise<TTSResult>;

  /** Get a specific provider */
  getProvider(provider: TTSProvider): AnyTTSProvider | null;

  /** Get available voices for a provider */
  getVoices(provider?: TTSProvider): Promise<VoiceConfig[]>;

  /** List available providers */
  getAvailableProviders(): TTSProvider[];

  /** Check if any provider is configured */
  isConfigured(): boolean;
}

/**
 * Create a unified TTS service
 */
export function createTTSService(config: MediaConfig): TTSService {
  // Initialize providers
  const providers: Partial<Record<TTSProvider, AnyTTSProvider>> = {};

  if (config.openai?.apiKey) {
    providers.openai = createOpenAITTS(config.openai);
  }

  if (config.elevenlabs?.apiKey) {
    providers.elevenlabs = createElevenLabsTTS(config.elevenlabs);
  }

  if (config.google?.apiKey || config.google?.credentials) {
    providers.google = createGoogleTTS(config.google);
  }

  return {
    async synthesize(text: string, options?: Partial<TTSOptions>): Promise<TTSResult> {
      const providerName = options?.provider ?? "openai";
      const provider = providers[providerName];

      if (!provider) {
        // Try fallback to any available provider
        const available = Object.keys(providers) as TTSProvider[];
        if (available.length === 0) {
          return { success: false, error: "No TTS provider configured" };
        }

        const fallbackName = available[0];
        if (!fallbackName) {
          return { success: false, error: "No TTS provider configured" };
        }
        const fallback = providers[fallbackName];
        if (!fallback) {
          return { success: false, error: "No TTS provider configured" };
        }

        return fallback.synthesize(text, { ...options, provider: fallbackName });
      }

      return provider.synthesize(text, options);
    },

    getProvider(provider: TTSProvider): AnyTTSProvider | null {
      return providers[provider] ?? null;
    },

    async getVoices(provider?: TTSProvider): Promise<VoiceConfig[]> {
      if (provider) {
        const p = providers[provider];
        if (!p) return [];

        if ("getVoices" in p) {
          const voices = p.getVoices();
          return voices instanceof Promise ? voices : Promise.resolve(voices);
        }
        return [];
      }

      // Return voices from all providers
      const allVoices: VoiceConfig[] = [];
      for (const [name, p] of Object.entries(providers)) {
        if (p && "getVoices" in p) {
          const voices = p.getVoices();
          const resolvedVoices = voices instanceof Promise ? await voices : voices;
          // Add provider prefix to voice names for clarity
          for (const voice of resolvedVoices) {
            allVoices.push({
              ...voice,
              name: `[${name}] ${voice.name ?? voice.voiceId}`,
            });
          }
        }
      }
      return allVoices;
    },

    getAvailableProviders(): TTSProvider[] {
      return Object.keys(providers) as TTSProvider[];
    },

    isConfigured(): boolean {
      return Object.keys(providers).length > 0;
    },
  };
}
