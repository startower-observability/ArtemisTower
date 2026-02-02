/**
 * OpenAI Whisper STT Provider
 *
 * Uses OpenAI's Whisper API for speech-to-text transcription.
 */

import type { OpenAIAudioConfig, STTOptions, STTResult } from "../types.js";

export interface OpenAISTTProvider {
  /** Transcribe audio to text */
  transcribe(audio: Buffer | string, options?: Partial<STTOptions>): Promise<STTResult>;

  /** Translate audio to English text */
  translate(audio: Buffer | string, options?: Partial<STTOptions>): Promise<STTResult>;

  /** Check if provider is configured */
  isConfigured(): boolean;
}

interface WhisperResponse {
  text: string;
  language?: string;
  duration?: number;
  words?: Array<{
    word: string;
    start: number;
    end: number;
  }>;
  segments?: Array<{
    id: number;
    start: number;
    end: number;
    text: string;
    tokens: number[];
    temperature: number;
    avg_logprob: number;
    compression_ratio: number;
    no_speech_prob: number;
  }>;
}

/**
 * Create an OpenAI Whisper STT provider
 */
export function createOpenAISTT(config: OpenAIAudioConfig): OpenAISTTProvider {
  const baseUrl = config.baseUrl ?? "https://api.openai.com/v1";

  async function transcribeAudio(
    audio: Buffer | string,
    endpoint: "transcriptions" | "translations",
    options: Partial<STTOptions> = {}
  ): Promise<STTResult> {
    if (!config.apiKey) {
      return { success: false, error: "OpenAI API key not configured" };
    }

    try {
      // Prepare form data
      const formData = new FormData();

      // Handle audio input
      if (typeof audio === "string") {
        // It's a file path - read it
        const file = Bun.file(audio);
        const buffer = await file.arrayBuffer();
        const blob = new Blob([buffer], { type: file.type || "audio/mp3" });
        formData.append("file", blob, "audio.mp3");
      } else {
        // It's a Buffer
        const blob = new Blob([audio], { type: "audio/mp3" });
        formData.append("file", blob, "audio.mp3");
      }

      // Add model
      formData.append("model", options.model ?? "whisper-1");

      // Add optional parameters
      if (options.language && endpoint === "transcriptions") {
        formData.append("language", options.language);
      }

      if (options.prompt) {
        formData.append("prompt", options.prompt);
      }

      // Request verbose JSON for timestamps
      if (options.timestamps) {
        formData.append("response_format", "verbose_json");
        formData.append("timestamp_granularities[]", "word");
      } else {
        formData.append("response_format", "verbose_json");
      }

      // Make request
      const response = await fetch(`${baseUrl}/audio/${endpoint}`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${config.apiKey}`,
          ...(config.organization ? { "OpenAI-Organization": config.organization } : {}),
        },
        body: formData,
      });

      if (!response.ok) {
        const error = await response.text();
        return { success: false, error: `OpenAI API error: ${error}` };
      }

      const data = (await response.json()) as WhisperResponse;

      // Build result
      const result: STTResult = {
        success: true,
        text: data.text,
        language: data.language,
        duration: data.duration,
      };

      // Add word timestamps if available
      if (options.timestamps && data.words) {
        result.words = data.words.map((w) => ({
          word: w.word,
          start: w.start,
          end: w.end,
        }));
      }

      return result;
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : "Unknown transcription error",
      };
    }
  }

  return {
    async transcribe(audio: Buffer | string, options?: Partial<STTOptions>): Promise<STTResult> {
      return transcribeAudio(audio, "transcriptions", options);
    },

    async translate(audio: Buffer | string, options?: Partial<STTOptions>): Promise<STTResult> {
      return transcribeAudio(audio, "translations", options);
    },

    isConfigured(): boolean {
      return !!config.apiKey;
    },
  };
}
