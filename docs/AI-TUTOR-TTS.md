# AI Ustoz TTS

The authenticated mobile endpoint is `POST /api/ai/tts`. It returns raw audio bytes:
- Grok: `audio/mpeg` (MP3)
- Gemini 3.8 Flash TTS: `audio/wav` (16-bit PCM WAV)

The API selects the primary provider with `TTS_PROVIDER` and automatically tries the other provider if synthesis fails. The request may optionally override the provider with `provider: "grok" | "gemini"`.

## Railway environment

Set these variables on the API service:

- `TTS_PROVIDER=gemini` (or `grok`)
- `XAI_API_KEY` — xAI API key. Required for Grok fallback.
- `XAI_TTS_VOICE=eve` — optional Grok voice.
- `GOOGLE_CLOUD_PROJECT` — Google Cloud project ID.
- `GOOGLE_SERVICE_ACCOUNT_JSON` — complete service-account JSON. Keep it secret; never put it in the mobile app or Git.
- `GEMINI_TTS_MODEL=gemini-3.8-flash-tts` — optional; `gemini-3.8-flash-lite-tts` is the lower-latency/cost alternative.
- `GEMINI_TTS_LOCATION=global` — optional; supported values are `global`, `us`, or `eu`.

The service account needs permission to invoke Gemini Enterprise Agent Platform models (for example, the Vertex AI user role), and the Gemini Enterprise Agent Platform API must be enabled for the project.

**Authentication note:** Gemini 3.8 Flash TTS is served through Google Cloud Agent Platform. Its documented REST flow uses an OAuth 2.0 bearer token, not an AI Studio `GEMINI_API_KEY` header. The backend creates the short-lived OAuth token from `GOOGLE_SERVICE_ACCOUNT_JSON`. Do not add Google credentials to the app.

## Request example

```json
{
  "text": "Assalomu alaykum. Bugun uchburchaklarni o‘rganamiz.",
  "language": "uz"
}
```

The mobile app stores each response in the device cache, plays it with `expo-audio`, and deletes the temporary audio file after playback or stop. Lesson speech is split into short segments; the next segment is prefetched while the current segment plays. Board text is revealed against playback progress.

## Logs

Each provider attempt logs its provider, HTTP status (when available), response/error detail, byte count on success, and duration. API keys and service-account contents are never logged.
