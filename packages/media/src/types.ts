/**
 * @artemis/media - Types
 *
 * Type definitions for media processing.
 */

import { z } from "zod";

// ============================================================================
// STT (Speech-to-Text) Types
// ============================================================================

/** Supported STT providers */
export type STTProvider = "openai" | "deepgram" | "google";

/** STT request options */
export interface STTOptions {
  /** STT provider to use */
  provider: STTProvider;
  /** Language code (e.g., "en", "id", "es") */
  language?: string | undefined;
  /** Model to use (provider-specific) */
  model?: string | undefined;
  /** Enable word-level timestamps */
  timestamps?: boolean | undefined;
  /** Enable speaker diarization */
  diarization?: boolean | undefined;
  /** Custom prompt/context for better transcription */
  prompt?: string | undefined;
}

/** Word-level timestamp */
export interface WordTimestamp {
  word: string;
  start: number;
  end: number;
  confidence?: number | undefined;
  speaker?: string | undefined;
}

/** STT transcription result */
export interface STTResult {
  success: boolean;
  /** Full transcription text */
  text?: string | undefined;
  /** Language detected or used */
  language?: string | undefined;
  /** Confidence score (0-1) */
  confidence?: number | undefined;
  /** Word-level timestamps if requested */
  words?: WordTimestamp[] | undefined;
  /** Duration of audio in seconds */
  duration?: number | undefined;
  /** Error message if failed */
  error?: string | undefined;
}

// ============================================================================
// TTS (Text-to-Speech) Types
// ============================================================================

/** Supported TTS providers */
export type TTSProvider = "openai" | "elevenlabs" | "google";

/** Voice configuration */
export interface VoiceConfig {
  /** Voice ID or name */
  voiceId: string;
  /** Display name */
  name?: string | undefined;
  /** Language code */
  language?: string | undefined;
  /** Gender */
  gender?: "male" | "female" | "neutral" | undefined;
  /** Voice style/accent */
  style?: string | undefined;
}

/** TTS request options */
export interface TTSOptions {
  /** TTS provider to use */
  provider: TTSProvider;
  /** Voice to use */
  voice: string;
  /** Model to use (provider-specific) */
  model?: string | undefined;
  /** Speaking speed (0.25-4.0) */
  speed?: number | undefined;
  /** Pitch adjustment (-1 to 1) */
  pitch?: number | undefined;
  /** Output format */
  format?: "mp3" | "opus" | "aac" | "flac" | "wav" | "pcm" | undefined;
  /** Stability (ElevenLabs) */
  stability?: number | undefined;
  /** Similarity boost (ElevenLabs) */
  similarityBoost?: number | undefined;
  /** Style exaggeration (ElevenLabs) */
  style?: number | undefined;
}

/** TTS synthesis result */
export interface TTSResult {
  success: boolean;
  /** Audio data as Buffer */
  audio?: Buffer | undefined;
  /** Audio format */
  format?: string | undefined;
  /** Duration in seconds */
  duration?: number | undefined;
  /** Content type (MIME) */
  contentType?: string | undefined;
  /** Error message if failed */
  error?: string | undefined;
}

// ============================================================================
// Audio Processing Types
// ============================================================================

/** Audio file info */
export interface AudioInfo {
  /** File path or URL */
  source: string;
  /** MIME type */
  mimeType: string;
  /** File size in bytes */
  size?: number | undefined;
  /** Duration in seconds */
  duration?: number | undefined;
  /** Sample rate */
  sampleRate?: number | undefined;
  /** Number of channels */
  channels?: number | undefined;
  /** Bitrate */
  bitrate?: number | undefined;
}

/** Audio conversion options */
export interface AudioConversionOptions {
  /** Target format */
  format: "mp3" | "wav" | "ogg" | "opus" | "flac" | "m4a";
  /** Target sample rate */
  sampleRate?: number | undefined;
  /** Target channels (1=mono, 2=stereo) */
  channels?: number | undefined;
  /** Target bitrate */
  bitrate?: number | undefined;
}

// ============================================================================
// Provider Configuration
// ============================================================================

/** OpenAI configuration */
export interface OpenAIAudioConfig {
  apiKey: string;
  baseUrl?: string | undefined;
  organization?: string | undefined;
}

/** Deepgram configuration */
export interface DeepgramConfig {
  apiKey: string;
  baseUrl?: string | undefined;
}

/** ElevenLabs configuration */
export interface ElevenLabsConfig {
  apiKey: string;
  baseUrl?: string | undefined;
}

/** Google Cloud configuration */
export interface GoogleCloudConfig {
  apiKey?: string | undefined;
  projectId?: string | undefined;
  credentials?: Record<string, unknown> | undefined;
}

/** Combined media configuration */
export interface MediaConfig {
  openai?: OpenAIAudioConfig | undefined;
  deepgram?: DeepgramConfig | undefined;
  elevenlabs?: ElevenLabsConfig | undefined;
  google?: GoogleCloudConfig | undefined;
}

// ============================================================================
// Zod Schemas
// ============================================================================

export const STTOptionsSchema = z.object({
  provider: z.enum(["openai", "deepgram", "google"]),
  language: z.string().optional(),
  model: z.string().optional(),
  timestamps: z.boolean().optional(),
  diarization: z.boolean().optional(),
  prompt: z.string().optional(),
});

export const TTSOptionsSchema = z.object({
  provider: z.enum(["openai", "elevenlabs", "google"]),
  voice: z.string(),
  model: z.string().optional(),
  speed: z.number().min(0.25).max(4).optional(),
  pitch: z.number().min(-1).max(1).optional(),
  format: z.enum(["mp3", "opus", "aac", "flac", "wav", "pcm"]).optional(),
  stability: z.number().min(0).max(1).optional(),
  similarityBoost: z.number().min(0).max(1).optional(),
  style: z.number().min(0).max(1).optional(),
});

// ============================================================================
// Default Configurations
// ============================================================================

export const DEFAULT_STT_OPTIONS: Partial<STTOptions> = {
  provider: "openai",
  language: "en",
  timestamps: false,
  diarization: false,
};

export const DEFAULT_TTS_OPTIONS: Partial<TTSOptions> = {
  provider: "openai",
  voice: "alloy",
  model: "tts-1",
  speed: 1.0,
  format: "mp3",
};

// OpenAI TTS voices
export const OPENAI_VOICES = ["alloy", "echo", "fable", "onyx", "nova", "shimmer"] as const;
export type OpenAIVoice = (typeof OPENAI_VOICES)[number];

// OpenAI Whisper models
export const OPENAI_WHISPER_MODELS = ["whisper-1"] as const;
export type OpenAIWhisperModel = (typeof OPENAI_WHISPER_MODELS)[number];

// OpenAI TTS models
export const OPENAI_TTS_MODELS = ["tts-1", "tts-1-hd"] as const;
export type OpenAITTSModel = (typeof OPENAI_TTS_MODELS)[number];
