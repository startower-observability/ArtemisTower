# @artemis/media

Speech-to-text (STT) and text-to-speech (TTS) providers.

## Installation

```bash
bun add @artemis/media
```

## Features

### STT Providers
- OpenAI Whisper
- Deepgram
- Google Cloud Speech

### TTS Providers
- OpenAI TTS
- ElevenLabs
- Google Cloud TTS

## Usage

### Speech-to-Text

```typescript
import { MediaService } from '@artemis/media';

const media = new MediaService(config);

// Transcribe audio
const text = await media.transcribe({
  audio: audioBuffer,
  provider: 'openai',
  language: 'en'
});
```

### Text-to-Speech

```typescript
// Synthesize speech
const audio = await media.synthesize({
  text: 'Hello, world!',
  provider: 'elevenlabs',
  voice: 'Rachel'
});

// List available voices
const voices = await media.listVoices('google');
```

## Provider Configuration

### OpenAI

```typescript
{
  stt: { provider: 'openai', model: 'whisper-1' },
  tts: { provider: 'openai', voice: 'alloy' }
}
```

### Deepgram

```typescript
{
  stt: { provider: 'deepgram', model: 'nova-2' }
}
```

### ElevenLabs

```typescript
{
  tts: { 
    provider: 'elevenlabs', 
    voice: 'Rachel',
    modelId: 'eleven_turbo_v2'
  }
}
```

### Google Cloud

```typescript
{
  stt: { provider: 'google', model: 'latest_long' },
  tts: { 
    provider: 'google', 
    voice: 'en-US-Neural2-J',
    languageCode: 'en-US'
  }
}
```
