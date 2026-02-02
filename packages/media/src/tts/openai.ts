/**
 * OpenAI TTS Provider
 *
 * Uses OpenAI's TTS API for text-to-speech synthesis.
 */

import type { OpenAIAudioConfig, TTSOptions, TTSResult, VoiceConfig } from "../types.js";
import { OPENAI_VOICES } from "../types.js";

export interface OpenAITTSProvider {
  /** Synthesize speech from text */
  synthesize(text: string, options?: Partial<TTSOptions>): Promise<TTSResult>;

  /** Get available voices */
  getVoices(): VoiceConfig[];

  /** Check if provider is configured */
  isConfigured(): boolean;
}

/**
 * Create an OpenAI TTS provider
 */
export function createOpenAITTS(config: OpenAIAudioConfig): OpenAITTSProvider {
  const baseUrl = config.baseUrl ?? "https://api.openai.com/v1";

  return {
    async synthesize(text: string, options?: Partial<TTSOptions>): Promise<TTSResult> {
      if (!config.apiKey) {
        return { success: false, error: "OpenAI API key not configured" };
      }

      if (!text.trim()) {
        return { success: false, error: "Text cannot be empty" };
      }

      // OpenAI TTS has a 4096 character limit
      if (text.length > 4096) {
        return { success: false, error: "Text exceeds 4096 character limit" };
      }

      try {
        const model = options?.model ?? "tts-1";
        const voice = options?.voice ?? "alloy";
        const format = options?.format ?? "mp3";
        const speed = Math.max(0.25, Math.min(4.0, options?.speed ?? 1.0));

        const response = await fetch(`${baseUrl}/audio/speech`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${config.apiKey}`,
            "Content-Type": "application/json",
            ...(config.organization ? { "OpenAI-Organization": config.organization } : {}),
          },
          body: JSON.stringify({
            model,
            input: text,
            voice,
            response_format: format,
            speed,
          }),
        });

        if (!response.ok) {
          const error = await response.text();
          return { success: false, error: `OpenAI TTS error: ${error}` };
        }

        const audioBuffer = Buffer.from(await response.arrayBuffer());

        // Map format to content type
        const contentTypes: Record<string, string> = {
          mp3: "audio/mpeg",
          opus: "audio/opus",
          aac: "audio/aac",
          flac: "audio/flac",
          wav: "audio/wav",
          pcm: "audio/L16",
        };

        return {
          success: true,
          audio: audioBuffer,
          format,
          contentType: contentTypes[format] ?? "audio/mpeg",
        };
      } catch (error) {
        return {
          success: false,
          error: error instanceof Error ? error.message : "Unknown TTS error",
        };
      }
    },

    getVoices(): VoiceConfig[] {
      return OPENAI_VOICES.map((voice) => ({
        voiceId: voice,
        name: voice.charAt(0).toUpperCase() + voice.slice(1),
        language: "en",
      }));
    },

    isConfigured(): boolean {
      return !!config.apiKey;
    },
  };
}
