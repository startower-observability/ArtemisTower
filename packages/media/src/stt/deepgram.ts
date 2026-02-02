/**
 * Deepgram STT Provider
 *
 * Uses Deepgram's API for speech-to-text transcription.
 */

import type { DeepgramConfig, STTOptions, STTResult } from "../types.js";

export interface DeepgramSTTProvider {
  /** Transcribe audio to text */
  transcribe(audio: Buffer | string, options?: Partial<STTOptions>): Promise<STTResult>;

  /** Check if provider is configured */
  isConfigured(): boolean;
}

interface DeepgramResponse {
  results?: {
    channels?: Array<{
      alternatives?: Array<{
        transcript?: string;
        confidence?: number;
        words?: Array<{
          word: string;
          start: number;
          end: number;
          confidence: number;
          speaker?: number;
        }>;
      }>;
      detected_language?: string;
    }>;
  };
  metadata?: {
    duration?: number;
    channels?: number;
  };
}

/**
 * Create a Deepgram STT provider
 */
export function createDeepgramSTT(config: DeepgramConfig): DeepgramSTTProvider {
  const baseUrl = config.baseUrl ?? "https://api.deepgram.com/v1";

  return {
    async transcribe(audio: Buffer | string, options?: Partial<STTOptions>): Promise<STTResult> {
      if (!config.apiKey) {
        return { success: false, error: "Deepgram API key not configured" };
      }

      try {
        // Get audio data
        let audioBuffer: Buffer;
        let contentType = "audio/mp3";

        if (typeof audio === "string") {
          const file = Bun.file(audio);
          audioBuffer = Buffer.from(await file.arrayBuffer());
          contentType = file.type || "audio/mp3";
        } else {
          audioBuffer = audio;
        }

        // Build query parameters
        const params = new URLSearchParams();
        params.set("model", options?.model ?? "nova-2");
        params.set("smart_format", "true");

        if (options?.language) {
          params.set("language", options.language);
        } else {
          params.set("detect_language", "true");
        }

        if (options?.timestamps) {
          params.set("punctuate", "true");
        }

        if (options?.diarization) {
          params.set("diarize", "true");
        }

        // Make request
        const response = await fetch(`${baseUrl}/listen?${params.toString()}`, {
          method: "POST",
          headers: {
            Authorization: `Token ${config.apiKey}`,
            "Content-Type": contentType,
          },
          body: audioBuffer,
        });

        if (!response.ok) {
          const error = await response.text();
          return { success: false, error: `Deepgram API error: ${error}` };
        }

        const data = (await response.json()) as DeepgramResponse;

        // Extract results
        const channel = data.results?.channels?.[0];
        const alternative = channel?.alternatives?.[0];

        if (!alternative) {
          return { success: false, error: "No transcription result returned" };
        }

        const result: STTResult = {
          success: true,
          text: alternative.transcript ?? "",
          confidence: alternative.confidence,
          language: channel?.detected_language,
          duration: data.metadata?.duration,
        };

        // Add word timestamps if available
        if (options?.timestamps && alternative.words) {
          result.words = alternative.words.map((w) => ({
            word: w.word,
            start: w.start,
            end: w.end,
            confidence: w.confidence,
            speaker: w.speaker !== undefined ? `Speaker ${w.speaker}` : undefined,
          }));
        }

        return result;
      } catch (error) {
        return {
          success: false,
          error: error instanceof Error ? error.message : "Unknown transcription error",
        };
      }
    },

    isConfigured(): boolean {
      return !!config.apiKey;
    },
  };
}
