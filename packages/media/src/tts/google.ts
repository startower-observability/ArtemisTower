/**
 * Google Cloud Text-to-Speech Provider
 *
 * Uses Google Cloud Text-to-Speech API for speech synthesis.
 * Supports Standard, WaveNet, and Neural2 voices.
 *
 * Authentication:
 * - API Key: Simple key-based auth
 * - Service Account: Full features with JSON credentials
 *
 * @see https://cloud.google.com/text-to-speech/docs
 */

import type { GoogleCloudConfig, TTSOptions, TTSResult, VoiceConfig } from "../types.js";

export interface GoogleTTSProvider {
  /** Synthesize speech from text */
  synthesize(text: string, options?: Partial<TTSOptions>): Promise<TTSResult>;

  /** Get available voices */
  getVoices(): Promise<VoiceConfig[]>;

  /** Check if provider is configured */
  isConfigured(): boolean;
}

// Google Cloud TTS API response types
interface GoogleSynthesizeResponse {
  audioContent: string; // Base64 encoded audio
}

interface GoogleVoice {
  languageCodes: string[];
  name: string;
  ssmlGender: "MALE" | "FEMALE" | "NEUTRAL";
  naturalSampleRateHertz: number;
}

interface GoogleListVoicesResponse {
  voices: GoogleVoice[];
}

interface GoogleErrorResponse {
  error: {
    code: number;
    message: string;
    status: string;
  };
}

// Audio encoding types
type AudioEncoding = "LINEAR16" | "MP3" | "OGG_OPUS" | "MULAW" | "ALAW";

// Map TTSOptions format to Google encoding
function mapFormatToEncoding(format: string | undefined): AudioEncoding {
  switch (format) {
    case "wav":
    case "pcm":
      return "LINEAR16";
    case "opus":
      return "OGG_OPUS";
    default:
      return "MP3";
  }
}

// Map Google encoding to content type
function getContentType(encoding: AudioEncoding): string {
  switch (encoding) {
    case "LINEAR16":
      return "audio/wav";
    case "OGG_OPUS":
      return "audio/ogg";
    default:
      return "audio/mpeg";
  }
}

// Map Google encoding to format string
function getFormatString(encoding: AudioEncoding): string {
  switch (encoding) {
    case "LINEAR16":
      return "wav";
    case "OGG_OPUS":
      return "opus";
    default:
      return "mp3";
  }
}

// Default Google Cloud TTS voices (popular ones)
export const GOOGLE_TTS_VOICES: VoiceConfig[] = [
  // English (US) - Neural2
  { voiceId: "en-US-Neural2-A", name: "Neural2 Female A", language: "en-US", gender: "female" },
  { voiceId: "en-US-Neural2-C", name: "Neural2 Female C", language: "en-US", gender: "female" },
  { voiceId: "en-US-Neural2-D", name: "Neural2 Male D", language: "en-US", gender: "male" },
  { voiceId: "en-US-Neural2-F", name: "Neural2 Female F", language: "en-US", gender: "female" },
  { voiceId: "en-US-Neural2-I", name: "Neural2 Male I", language: "en-US", gender: "male" },
  { voiceId: "en-US-Neural2-J", name: "Neural2 Male J", language: "en-US", gender: "male" },

  // English (US) - WaveNet
  { voiceId: "en-US-Wavenet-A", name: "Wavenet Female A", language: "en-US", gender: "female" },
  { voiceId: "en-US-Wavenet-B", name: "Wavenet Male B", language: "en-US", gender: "male" },
  { voiceId: "en-US-Wavenet-C", name: "Wavenet Female C", language: "en-US", gender: "female" },
  { voiceId: "en-US-Wavenet-D", name: "Wavenet Male D", language: "en-US", gender: "male" },

  // English (GB)
  { voiceId: "en-GB-Neural2-A", name: "UK Neural2 Female A", language: "en-GB", gender: "female" },
  { voiceId: "en-GB-Neural2-B", name: "UK Neural2 Male B", language: "en-GB", gender: "male" },
  { voiceId: "en-GB-Neural2-C", name: "UK Neural2 Female C", language: "en-GB", gender: "female" },
  { voiceId: "en-GB-Neural2-D", name: "UK Neural2 Male D", language: "en-GB", gender: "male" },

  // Spanish
  {
    voiceId: "es-ES-Neural2-A",
    name: "Spanish Neural2 Female",
    language: "es-ES",
    gender: "female",
  },
  { voiceId: "es-ES-Neural2-B", name: "Spanish Neural2 Male", language: "es-ES", gender: "male" },
  {
    voiceId: "es-US-Neural2-A",
    name: "Spanish US Neural2 Female",
    language: "es-US",
    gender: "female",
  },
  {
    voiceId: "es-US-Neural2-B",
    name: "Spanish US Neural2 Male",
    language: "es-US",
    gender: "male",
  },

  // French
  {
    voiceId: "fr-FR-Neural2-A",
    name: "French Neural2 Female",
    language: "fr-FR",
    gender: "female",
  },
  { voiceId: "fr-FR-Neural2-B", name: "French Neural2 Male", language: "fr-FR", gender: "male" },

  // German
  {
    voiceId: "de-DE-Neural2-A",
    name: "German Neural2 Female",
    language: "de-DE",
    gender: "female",
  },
  { voiceId: "de-DE-Neural2-B", name: "German Neural2 Male", language: "de-DE", gender: "male" },

  // Italian
  {
    voiceId: "it-IT-Neural2-A",
    name: "Italian Neural2 Female",
    language: "it-IT",
    gender: "female",
  },
  { voiceId: "it-IT-Neural2-C", name: "Italian Neural2 Male", language: "it-IT", gender: "male" },

  // Portuguese (Brazil)
  {
    voiceId: "pt-BR-Neural2-A",
    name: "Portuguese BR Neural2 Female",
    language: "pt-BR",
    gender: "female",
  },
  {
    voiceId: "pt-BR-Neural2-B",
    name: "Portuguese BR Neural2 Male",
    language: "pt-BR",
    gender: "male",
  },

  // Japanese
  {
    voiceId: "ja-JP-Neural2-B",
    name: "Japanese Neural2 Female",
    language: "ja-JP",
    gender: "female",
  },
  { voiceId: "ja-JP-Neural2-C", name: "Japanese Neural2 Male", language: "ja-JP", gender: "male" },

  // Korean
  {
    voiceId: "ko-KR-Neural2-A",
    name: "Korean Neural2 Female",
    language: "ko-KR",
    gender: "female",
  },
  { voiceId: "ko-KR-Neural2-C", name: "Korean Neural2 Male", language: "ko-KR", gender: "male" },

  // Chinese (Mandarin)
  {
    voiceId: "cmn-CN-Wavenet-A",
    name: "Mandarin Wavenet Female",
    language: "cmn-CN",
    gender: "female",
  },
  {
    voiceId: "cmn-CN-Wavenet-B",
    name: "Mandarin Wavenet Male",
    language: "cmn-CN",
    gender: "male",
  },

  // Indonesian
  {
    voiceId: "id-ID-Wavenet-A",
    name: "Indonesian Wavenet Female",
    language: "id-ID",
    gender: "female",
  },
  {
    voiceId: "id-ID-Wavenet-B",
    name: "Indonesian Wavenet Male",
    language: "id-ID",
    gender: "male",
  },
];

/**
 * Create a Google Cloud Text-to-Speech provider
 */
export function createGoogleTTS(config: GoogleCloudConfig): GoogleTTSProvider {
  const baseUrl = "https://texttospeech.googleapis.com/v1";

  // Cache for voices
  let cachedVoices: VoiceConfig[] | null = null;

  return {
    async synthesize(text: string, options?: Partial<TTSOptions>): Promise<TTSResult> {
      if (!config.apiKey && !config.credentials) {
        return { success: false, error: "Google Cloud credentials not configured" };
      }

      if (!text.trim()) {
        return { success: false, error: "Text cannot be empty" };
      }

      // Google TTS has a 5000 character limit per request
      if (text.length > 5000) {
        return { success: false, error: "Text exceeds 5000 character limit" };
      }

      try {
        // Determine voice and language
        const voice = options?.voice ?? "en-US-Neural2-D";
        const languageCode = voice.split("-").slice(0, 2).join("-");

        // Map speed (Google uses 0.25-4.0 range)
        const speakingRate = Math.max(0.25, Math.min(4.0, options?.speed ?? 1.0));

        // Map pitch (-20.0 to 20.0 semitones, we convert from -1 to 1)
        const pitch = (options?.pitch ?? 0) * 20;

        // Map format to encoding
        const audioEncoding = mapFormatToEncoding(options?.format);

        // Build request body
        const requestBody = {
          input: {
            // Use SSML if text contains SSML tags, otherwise plain text
            ...(text.includes("<speak>") ? { ssml: text } : { text }),
          },
          voice: {
            languageCode,
            name: voice,
          },
          audioConfig: {
            audioEncoding,
            speakingRate,
            pitch,
            // Use higher sample rate for Neural2/WaveNet voices
            sampleRateHertz: voice.includes("Neural2") || voice.includes("Wavenet") ? 24000 : 16000,
          },
        };

        // Build URL with API key if using key-based auth
        let url = `${baseUrl}/text:synthesize`;
        const headers: Record<string, string> = {
          "Content-Type": "application/json",
        };

        if (config.apiKey) {
          url += `?key=${config.apiKey}`;
        }
        // Note: For service account auth, we'd need to implement JWT token generation

        // Make request
        const response = await fetch(url, {
          method: "POST",
          headers,
          body: JSON.stringify(requestBody),
        });

        if (!response.ok) {
          const errorData = (await response.json()) as GoogleErrorResponse;
          return {
            success: false,
            error: `Google Cloud TTS error: ${errorData.error?.message ?? response.statusText}`,
          };
        }

        const data = (await response.json()) as GoogleSynthesizeResponse;

        // Decode base64 audio
        const audioBuffer = Buffer.from(data.audioContent, "base64");

        return {
          success: true,
          audio: audioBuffer,
          format: getFormatString(audioEncoding),
          contentType: getContentType(audioEncoding),
        };
      } catch (error) {
        return {
          success: false,
          error: error instanceof Error ? error.message : "Unknown TTS error",
        };
      }
    },

    async getVoices(): Promise<VoiceConfig[]> {
      // Return cached voices if available
      if (cachedVoices) {
        return cachedVoices;
      }

      // If no API key, return default voices
      if (!config.apiKey && !config.credentials) {
        return GOOGLE_TTS_VOICES;
      }

      try {
        // Build URL
        let url = `${baseUrl}/voices`;
        if (config.apiKey) {
          url += `?key=${config.apiKey}`;
        }

        const response = await fetch(url);

        if (!response.ok) {
          // Fall back to default voices
          return GOOGLE_TTS_VOICES;
        }

        const data = (await response.json()) as GoogleListVoicesResponse;

        // Convert to VoiceConfig
        cachedVoices = data.voices.map((v) => ({
          voiceId: v.name,
          name: v.name,
          language: v.languageCodes[0] ?? "en-US",
          gender: v.ssmlGender.toLowerCase() as "male" | "female" | "neutral",
        }));

        return cachedVoices;
      } catch {
        // Fall back to default voices on error
        return GOOGLE_TTS_VOICES;
      }
    },

    isConfigured(): boolean {
      return !!(config.apiKey || config.credentials);
    },
  };
}
