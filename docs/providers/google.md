---
title: Google
description: Google Gemini provider configuration
---

# Google

Goal: configure **Google** as your LLM backend.

Connect ArtemisTower to Google AI to access Gemini 2.0 Flash, 1.5 Pro, and other multimodal models.

## Quick Setup

1. **Get your API Key**: Visit [aistudio.google.com/app/apikey](https://aistudio.google.com/app/apikey) and create a new key.
2. **Authenticate**: Run the login command and paste your Gemini API key.
3. **Set Model**: Choose a Gemini model (e.g., `gemini-2.0-flash`).
4. **Start Chatting**: You are now ready to use Gemini.

## Auth Commands

Log in to Google Gemini using the CLI:

```bash
artemis auth login --provider google
```

## Model Selection

List and select Google models:

```bash
# List available Google models
artemis models list --provider google

# Set Gemini 2.0 Flash as your default model
artemis models set gemini-2.0-flash
```

## Sample Config

Google configuration in `config.json5`:

```json5
{
  "providers": {
    "google": {
      "enabled": true,
      // API Key is stored securely in the vault
    }
  },
  "agent": {
    "model": "gemini-2.0-flash"
  }
}
```

## Verify

Check your Google provider status:

```bash
artemis auth status --provider google
artemis status
```

## FAQ

**Q: Is Gemini 1.5 Pro supported?**
A: Yes, Gemini 1.5 Pro is supported and recommended for tasks requiring a very large context window (up to 2M tokens).

**Q: Does it support multimodal input?**
A: Yes, Gemini models in ArtemisTower support images, video, and audio analysis.

## Troubleshooting

### Region not supported
Google AI Studio has region restrictions. Ensure you are in a supported country or use a supported proxy.

### API key issues
Ensure you are using an "API Key" from Google AI Studio, not a GCP Service Account key, unless specifically configured for Vertex AI.
