# Normalized Message Format (NMF)

Goal: understand the **Normalized Message Format** used by all channels.

NMF is the standard message format used internally by ArtemisTower to ensure that the AI orchestrator can process messages from any platform uniformly.

## Quick Setup (Beginner)

1. **Define the structure**: All bridges translate platform-specific data into a unified NMF object.
2. **Implement Translation**: Ensure your bridge maps incoming data to the `NormalizedMessage` interface.
3. **Verify Flow**: Check the message bus to see NMF packets in transit.

### Sample Config
```json5
{
  "orchestrator": {
    // NMF is the default internal communication standard
    "messageFormat": "nmf"
  }
}
```

## Verify

To verify that NMF packets are being correctly routed through the system:

```bash
artemis status --deep
```

## FAQ

**What is the benefit of NMF?**
It decouple's the AI's logic from platform-specific quirks. Whether a message comes from WhatsApp or Discord, the orchestrator sees the same structure.

**Does it support media?**
Yes, NMF includes definitions for text, image, audio, video, file, and location types.

## Troubleshooting (Quick)

**Data loss during translation**
- **Fix**: Utilize the `metadata` field in the NMF structure to preserve platform-specific data that doesn't fit into standard fields.

**Schema validation errors**
- **Fix**: Ensure the `type` field matches one of the supported NMF message types (e.g., `text`, `image`).
