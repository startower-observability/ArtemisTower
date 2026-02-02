---
title: Nodes & Media
description: Audio and media processing for your AI agent
---

# Nodes & Media

Goal: go from **text-only interaction** → **full voice and media-aware capabilities** as quickly as possible

ArtemisTower nodes enable your agent to hear, speak, and process rich media. By configuring STT (Speech-to-Text) and TTS (Text-to-Speech) providers, you transform your agent into a versatile assistant capable of voice interactions across all supported channels.

<Card title="Audio" icon="microphone" href="/nodes/audio">
  STT and TTS providers, configuration, and usage
</Card>

## Overview

ArtemisTower supports multi-modal interactions via a dedicated media processing layer:

- **STT** (Speech-to-Text): Transcribe user voice messages into text for the agent.
- **TTS** (Text-to-Speech): Convert agent responses into natural-sounding speech.

## Supported Providers

### STT (Hearing)

| Provider | Quality | Speed | Best For |
|----------|---------|-------|----------|
| OpenAI Whisper | Excellent | Medium | High accuracy, multi-lingual |
| Deepgram | Excellent | Fast | Real-time applications |
| Google Cloud | Excellent | Fast | Enterprise reliability |

### TTS (Speaking)

| Provider | Quality | Voices | Best For |
|----------|---------|--------|----------|
| OpenAI TTS | Good | 6 | Simple, high-quality speech |
| ElevenLabs | Excellent | 100+ | Most realistic, human-like voices |
| Google Cloud | Excellent | 200+ | Wide language support |

## Quick Start (Beginner)

Use the `artemis` CLI to test your media configuration immediately.

```bash
# Transcribe an audio file
artemis audio transcribe input.mp3

# Synthesize text into speech
artemis audio synthesize "Hello world" --output output.mp3
```

## Why it matters

Voice is the most natural interface. By enabling Nodes (Tier 3), you move beyond the keyboard and allow your assistant to be used in "eyes-free" environments like driving or walking. The media layer ensures that large audio files are processed efficiently before being sent to the agent's core memory.

## FAQ

**Does transcribing audio cost tokens?**
Most providers charge per minute of audio, not per token. Check your provider's pricing (e.g., OpenAI charges $0.006/minute).

**Can I use multiple providers simultaneously?**
You can configure a primary provider in your `config.json5`, but you can override it for specific tasks using CLI flags or agent parameters.

## Troubleshooting (Quick)

**Audio file too large**
- Most providers have a 25MB limit for STT.
- Fix: Compress the audio to a lower bitrate or use the `artemis audio split` command (if available) before transcribing.

**TTS voice sounds robotic**
- You may be using a standard voice instead of a neural/HD voice.
- Fix: Change the `model` in your config to a high-definition version (e.g., `tts-1-hd` for OpenAI).
