/**
 * @artemis/media
 *
 * Media processing package for ArtemisTower.
 * Provides STT (Speech-to-Text) and TTS (Text-to-Speech) capabilities.
 *
 * Supported STT providers:
 * - OpenAI Whisper
 * - Deepgram
 *
 * Supported TTS providers:
 * - OpenAI TTS
 * - ElevenLabs
 */

// Types
export * from "./types.js";

// STT
export * from "./stt/index.js";

// TTS
export * from "./tts/index.js";

// ============================================================================
// Convenience: Create combined media service
// ============================================================================

import { type STTService, createSTTService } from "./stt/index.js";
import { type TTSService, createTTSService } from "./tts/index.js";
import type {
  MediaConfig,
  STTOptions,
  STTProvider,
  STTResult,
  TTSOptions,
  TTSProvider,
  TTSResult,
  VoiceConfig,
} from "./types.js";

/** Combined media service for STT and TTS */
export interface MediaService {
  /** STT service */
  stt: STTService;

  /** TTS service */
  tts: TTSService;

  /** Transcribe audio to text (shorthand) */
  transcribe(audio: Buffer | string, options?: Partial<STTOptions>): Promise<STTResult>;

  /** Synthesize text to speech (shorthand) */
  synthesize(text: string, options?: Partial<TTSOptions>): Promise<TTSResult>;

  /** Get all available voices */
  getVoices(provider?: TTSProvider): Promise<VoiceConfig[]>;

  /** Check if media services are configured */
  isConfigured(): { stt: boolean; tts: boolean };

  /** Get available providers */
  getProviders(): { stt: STTProvider[]; tts: TTSProvider[] };
}

/**
 * Create a combined media service
 */
export function createMediaService(config: MediaConfig): MediaService {
  const stt = createSTTService(config);
  const tts = createTTSService(config);

  return {
    stt,
    tts,

    async transcribe(audio: Buffer | string, options?: Partial<STTOptions>): Promise<STTResult> {
      return stt.transcribe(audio, options);
    },

    async synthesize(text: string, options?: Partial<TTSOptions>): Promise<TTSResult> {
      return tts.synthesize(text, options);
    },

    async getVoices(provider?: TTSProvider): Promise<VoiceConfig[]> {
      return tts.getVoices(provider);
    },

    isConfigured() {
      return {
        stt: stt.isConfigured(),
        tts: tts.isConfigured(),
      };
    },

    getProviders() {
      return {
        stt: stt.getAvailableProviders(),
        tts: tts.getAvailableProviders(),
      };
    },
  };
}

/**
 * Create media service from environment variables
 *
 * Reads API keys from:
 * - OPENAI_API_KEY (for OpenAI Whisper STT and TTS)
 * - DEEPGRAM_API_KEY (for Deepgram STT)
 * - ELEVENLABS_API_KEY (for ElevenLabs TTS)
 */
export function createMediaServiceFromEnv(): MediaService {
  const config: MediaConfig = {};

  if (process.env.OPENAI_API_KEY) {
    config.openai = {
      apiKey: process.env.OPENAI_API_KEY,
      baseUrl: process.env.OPENAI_BASE_URL,
      organization: process.env.OPENAI_ORGANIZATION,
    };
  }

  if (process.env.DEEPGRAM_API_KEY) {
    config.deepgram = {
      apiKey: process.env.DEEPGRAM_API_KEY,
      baseUrl: process.env.DEEPGRAM_BASE_URL,
    };
  }

  if (process.env.ELEVENLABS_API_KEY) {
    config.elevenlabs = {
      apiKey: process.env.ELEVENLABS_API_KEY,
      baseUrl: process.env.ELEVENLABS_BASE_URL,
    };
  }

  return createMediaService(config);
}
