---
title: Audio
description: Speech-to-text and text-to-speech configuration
---

# Audio

Goal: go from **silent agents** → **natural voice conversations** as quickly as possible

Artemis supports a variety of industry-leading audio providers. Configuration is handled centrally in your `config.json5`, allowing you to swap between providers for different cost or quality requirements.

## Speech-to-Text (STT)

### OpenAI Whisper
Best-in-class accuracy for most languages.

```json5
{
  "media": {
    "stt": {
      "provider": "openai",
      "model": "whisper-1"
    }
  }
}
```
*Requires: `OPENAI_API_KEY`*

### Deepgram
Optimized for low-latency, real-time transcription.

```json5
{
  "media": {
    "stt": {
      "provider": "deepgram",
      "model": "nova-2"
    }
  }
}
```
*Requires: `DEEPGRAM_API_KEY`*

## Text-to-Speech (TTS)

### OpenAI TTS
Simple integration with high-quality presets.

```json5
{
  "media": {
    "tts": {
      "provider": "openai",
      "voice": "alloy",
      "model": "tts-1-hd"
    }
  }
}
```
*Voices: alloy, echo, fable, onyx, nova, shimmer*

### ElevenLabs
The gold standard for human-like, expressive speech.

```json5
{
  "media": {
    "tts": {
      "provider": "elevenlabs",
      "voice": "Rachel",
      "modelId": "eleven_turbo_v2"
    }
  }
}
```
*Requires: `ELEVENLABS_API_KEY`*

## Usage

### Testing Transcription

```bash
# From a local file
artemis audio transcribe recording.mp3

# From a remote URL
artemis audio transcribe https://example.com/audio.mp3
```

### Testing Synthesis

```bash
# Save to a local file
artemis audio synthesize "Hello, I am Artemis." -o output.mp3

# Use a specific voice and provider
artemis audio synthesize "Hello" --voice Rachel --provider elevenlabs
```

## Why it matters

High-quality audio integration is essential for accessibility and premium user experiences. By abstracting these providers (Tier 3), Artemis allows you to build voice-first applications without being locked into a single vendor's API.

## FAQ

**Can I clone my own voice?**
Yes, if you use the ElevenLabs provider. You simply need to provide the `voiceId` of your cloned voice in the configuration.

**What audio formats are supported?**
Artemis supports MP3, WAV, FLAC, OGG, and WebM for input. Output is typically MP3 but can be configured based on the provider.

## Troubleshooting (Quick)

**API Key Errors**
- Ensure your keys are correctly set in the environment or via `artemis auth login`.
- Fix: Run `artemis auth status` to verify credentials.

**Transcription is inaccurate**
- Background noise can interfere with detection.
- Fix: Enable `stt.vad` (Voice Activity Detection) if supported by your provider to filter out silence.
