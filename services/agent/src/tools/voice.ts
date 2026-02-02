/**
 * Voice Tools for Agent
 *
 * Tools for transcribing audio and synthesizing speech.
 */

import {
  type MediaService,
  type STTOptions,
  type TTSOptions,
  createMediaServiceFromEnv,
} from "@artemis/media";
import type { ToolHandler, ToolRegistry } from "./registry.js";
import { defineTool } from "./registry.js";

// Lazy-initialize media service
let mediaService: MediaService | null = null;

function getMediaService(): MediaService {
  if (!mediaService) {
    mediaService = createMediaServiceFromEnv();
  }
  return mediaService;
}

// ============================================================================
// Transcribe Audio Tool
// ============================================================================

export const transcribeAudioTool = defineTool({
  name: "transcribe_audio",
  description: "Transcribe audio file to text using speech-to-text. Supports multiple languages.",
  parameters: {
    audio_path: {
      type: "string",
      description: "Path to the audio file to transcribe",
      required: true,
    },
    language: {
      type: "string",
      description: "Language code (e.g., 'en', 'id', 'es'). Auto-detects if not specified.",
    },
    provider: {
      type: "string",
      description: "STT provider to use: 'openai' (default) or 'deepgram'",
      enum: ["openai", "deepgram"],
    },
    timestamps: {
      type: "boolean",
      description: "Include word-level timestamps in result",
      default: false,
    },
  },
  required: ["audio_path"],
});

export const transcribeAudioHandler: ToolHandler = async (args) => {
  try {
    const media = getMediaService();

    if (!media.isConfigured().stt) {
      return {
        success: false,
        error:
          "No STT provider configured. Set OPENAI_API_KEY or DEEPGRAM_API_KEY environment variable.",
      };
    }

    const audioPath = String(args.audio_path);
    const options: Partial<STTOptions> = {};

    if (args.language) {
      options.language = String(args.language);
    }
    if (args.provider) {
      options.provider = args.provider as STTOptions["provider"];
    }
    if (args.timestamps) {
      options.timestamps = Boolean(args.timestamps);
    }

    const result = await media.transcribe(audioPath, options);

    if (!result.success) {
      return {
        success: false,
        error: result.error ?? "Transcription failed",
      };
    }

    return {
      success: true,
      output: {
        text: result.text,
        language: result.language,
        duration: result.duration,
        confidence: result.confidence,
        words: result.words,
      },
    };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Unknown transcription error",
    };
  }
};

// ============================================================================
// Synthesize Speech Tool
// ============================================================================

export const synthesizeSpeechTool = defineTool({
  name: "synthesize_speech",
  description: "Convert text to speech audio. Supports multiple voices and providers.",
  parameters: {
    text: {
      type: "string",
      description: "Text to convert to speech (max 4096 characters)",
      required: true,
    },
    voice: {
      type: "string",
      description:
        "Voice to use. OpenAI: alloy, echo, fable, onyx, nova, shimmer. ElevenLabs: use voice ID.",
      default: "alloy",
    },
    provider: {
      type: "string",
      description: "TTS provider to use: 'openai' (default) or 'elevenlabs'",
      enum: ["openai", "elevenlabs"],
    },
    output_path: {
      type: "string",
      description: "Path to save the audio file. Defaults to temp file if not specified.",
    },
    speed: {
      type: "number",
      description: "Speaking speed (0.25-4.0). Default is 1.0",
      default: 1.0,
    },
    format: {
      type: "string",
      description: "Output format: mp3 (default), opus, aac, flac",
      enum: ["mp3", "opus", "aac", "flac"],
    },
  },
  required: ["text"],
});

export const synthesizeSpeechHandler: ToolHandler = async (args) => {
  try {
    const media = getMediaService();

    if (!media.isConfigured().tts) {
      return {
        success: false,
        error:
          "No TTS provider configured. Set OPENAI_API_KEY or ELEVENLABS_API_KEY environment variable.",
      };
    }

    const text = String(args.text);
    if (!text.trim()) {
      return { success: false, error: "Text cannot be empty" };
    }

    if (text.length > 4096) {
      return { success: false, error: "Text exceeds 4096 character limit" };
    }

    const options: Partial<TTSOptions> = {};

    if (args.voice) {
      options.voice = String(args.voice);
    }
    if (args.provider) {
      options.provider = args.provider as TTSOptions["provider"];
    }
    if (args.speed) {
      options.speed = Number(args.speed);
    }
    if (args.format) {
      options.format = args.format as TTSOptions["format"];
    }

    const result = await media.synthesize(text, options);

    if (!result.success || !result.audio) {
      return {
        success: false,
        error: result.error ?? "Speech synthesis failed",
      };
    }

    // Save to file
    const outputPath = String(
      args.output_path ?? `/tmp/artemis-tts-${Date.now()}.${result.format ?? "mp3"}`
    );
    await Bun.write(outputPath, result.audio);

    return {
      success: true,
      output: {
        path: outputPath,
        format: result.format,
        size: result.audio.length,
        duration: result.duration,
        contentType: result.contentType,
      },
    };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Unknown TTS error",
    };
  }
};

// ============================================================================
// List Voices Tool
// ============================================================================

export const listVoicesTool = defineTool({
  name: "list_voices",
  description: "List available TTS voices from configured providers.",
  parameters: {
    provider: {
      type: "string",
      description: "Filter by provider: 'openai' or 'elevenlabs'",
      enum: ["openai", "elevenlabs"],
    },
  },
  required: [],
});

export const listVoicesHandler: ToolHandler = async (args) => {
  try {
    const media = getMediaService();

    if (!media.isConfigured().tts) {
      return {
        success: false,
        error: "No TTS provider configured.",
      };
    }

    const provider = args.provider as TTSOptions["provider"] | undefined;
    const voices = await media.getVoices(provider);

    return {
      success: true,
      output: {
        voices: voices.map((v) => ({
          id: v.voiceId,
          name: v.name ?? undefined,
          gender: v.gender ?? undefined,
          style: v.style ?? undefined,
          language: v.language ?? undefined,
        })),
        count: voices.length,
      },
    };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Unknown error",
    };
  }
};

// ============================================================================
// Register Voice Tools
// ============================================================================

/**
 * Register voice/audio tools with the agent
 */
export function registerVoiceTools(registry: ToolRegistry): void {
  registry.register(transcribeAudioTool, transcribeAudioHandler);
  registry.register(synthesizeSpeechTool, synthesizeSpeechHandler);
  registry.register(listVoicesTool, listVoicesHandler);
}
