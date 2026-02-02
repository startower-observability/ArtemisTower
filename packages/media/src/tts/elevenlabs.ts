/**
 * ElevenLabs TTS Provider
 *
 * Uses ElevenLabs API for high-quality text-to-speech synthesis.
 */

import type { ElevenLabsConfig, TTSOptions, TTSResult, VoiceConfig } from "../types.js";

export interface ElevenLabsTTSProvider {
  /** Synthesize speech from text */
  synthesize(text: string, options?: Partial<TTSOptions>): Promise<TTSResult>;

  /** Get available voices */
  getVoices(): Promise<VoiceConfig[]>;

  /** Check if provider is configured */
  isConfigured(): boolean;
}

// ElevenLabs API response types
interface ElevenLabsVoice {
  voice_id: string;
  name: string;
  category?: string;
  labels?: {
    gender?: string;
    accent?: string;
    description?: string;
    age?: string;
    use_case?: string;
  };
  preview_url?: string;
}

interface ElevenLabsVoicesResponse {
  voices: ElevenLabsVoice[];
}

// Default ElevenLabs voices (pre-made)
const DEFAULT_ELEVENLABS_VOICES: VoiceConfig[] = [
  { voiceId: "21m00Tcm4TlvDq8ikWAM", name: "Rachel", gender: "female", style: "calm" },
  { voiceId: "AZnzlk1XvdvUeBnXmlld", name: "Domi", gender: "female", style: "strong" },
  { voiceId: "EXAVITQu4vr4xnSDxMaL", name: "Bella", gender: "female", style: "soft" },
  { voiceId: "ErXwobaYiN019PkySvjV", name: "Antoni", gender: "male", style: "well-rounded" },
  { voiceId: "MF3mGyEYCl7XYWbV9V6O", name: "Elli", gender: "female", style: "emotional" },
  { voiceId: "TxGEqnHWrfWFTfGW9XjX", name: "Josh", gender: "male", style: "deep" },
  { voiceId: "VR6AewLTigWG4xSOukaG", name: "Arnold", gender: "male", style: "crisp" },
  { voiceId: "pNInz6obpgDQGcFmaJgB", name: "Adam", gender: "male", style: "deep" },
  { voiceId: "yoZ06aMxZJJ28mfd3POQ", name: "Sam", gender: "male", style: "raspy" },
];

/**
 * Create an ElevenLabs TTS provider
 */
export function createElevenLabsTTS(config: ElevenLabsConfig): ElevenLabsTTSProvider {
  const baseUrl = config.baseUrl ?? "https://api.elevenlabs.io/v1";

  return {
    async synthesize(text: string, options?: Partial<TTSOptions>): Promise<TTSResult> {
      if (!config.apiKey) {
        return { success: false, error: "ElevenLabs API key not configured" };
      }

      if (!text.trim()) {
        return { success: false, error: "Text cannot be empty" };
      }

      try {
        const voiceId = options?.voice ?? "21m00Tcm4TlvDq8ikWAM"; // Default to Rachel
        const model = options?.model ?? "eleven_multilingual_v2";
        const format = options?.format ?? "mp3";

        // Map format to ElevenLabs output_format
        const outputFormatMap: Record<string, string> = {
          mp3: "mp3_44100_128",
          opus: "opus_44100_128",
          aac: "aac_44100_128",
          pcm: "pcm_44100",
        };
        const outputFormat = outputFormatMap[format] ?? "mp3_44100_128";

        // Build voice settings
        const voiceSettings = {
          stability: options?.stability ?? 0.5,
          similarity_boost: options?.similarityBoost ?? 0.75,
          style: options?.style ?? 0,
          use_speaker_boost: true,
        };

        const response = await fetch(
          `${baseUrl}/text-to-speech/${voiceId}?output_format=${outputFormat}`,
          {
            method: "POST",
            headers: {
              "xi-api-key": config.apiKey,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              text,
              model_id: model,
              voice_settings: voiceSettings,
            }),
          }
        );

        if (!response.ok) {
          const error = await response.text();
          return { success: false, error: `ElevenLabs API error: ${error}` };
        }

        const audioBuffer = Buffer.from(await response.arrayBuffer());

        // Map format to content type
        const contentTypes: Record<string, string> = {
          mp3: "audio/mpeg",
          opus: "audio/opus",
          aac: "audio/aac",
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

    async getVoices(): Promise<VoiceConfig[]> {
      if (!config.apiKey) {
        return DEFAULT_ELEVENLABS_VOICES;
      }

      try {
        const response = await fetch(`${baseUrl}/voices`, {
          headers: {
            "xi-api-key": config.apiKey,
          },
        });

        if (!response.ok) {
          return DEFAULT_ELEVENLABS_VOICES;
        }

        const data = (await response.json()) as ElevenLabsVoicesResponse;

        return data.voices.map((voice) => ({
          voiceId: voice.voice_id,
          name: voice.name,
          gender: voice.labels?.gender as VoiceConfig["gender"],
          style: voice.labels?.description ?? voice.labels?.use_case,
          language: voice.labels?.accent,
        }));
      } catch {
        return DEFAULT_ELEVENLABS_VOICES;
      }
    },

    isConfigured(): boolean {
      return !!config.apiKey;
    },
  };
}

// Export default voices for convenience
export const ELEVENLABS_DEFAULT_VOICES = DEFAULT_ELEVENLABS_VOICES;
