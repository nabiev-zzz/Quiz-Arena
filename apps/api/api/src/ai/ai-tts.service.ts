import { createSign } from 'node:crypto';
import {
  BadRequestException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

type TtsProvider = 'grok' | 'gemini';
type TtsLanguage = 'uz' | 'ru' | 'en';

@Injectable()
export class AiTtsService {
  private readonly logger = new Logger(AiTtsService.name);

  constructor(private readonly config: ConfigService) {}

  async synthesize(input: {
    text: string;
    provider?: TtsProvider;
    voice?: string;
    language?: TtsLanguage;
  }): Promise<{ audio: Buffer; mimeType: string; provider: TtsProvider }> {
    const text = String(input.text ?? '').trim();
    if (!text) throw new BadRequestException('Ovozga aylantirish uchun matn bo‘sh.');
    if (text.length > 60_000) throw new BadRequestException('Ovoz matni 60 000 belgidan oshmasligi kerak.');

    const configured = (this.config.get<string>('TTS_PROVIDER') || 'gemini').toLowerCase();
    const primary = input.provider ?? (configured === 'grok' ? 'grok' : 'gemini');
    const order: TtsProvider[] = primary === 'grok' ? ['grok', 'gemini'] : ['gemini', 'grok'];
    const language = input.language ?? 'uz';
    let lastError: unknown;

    for (const provider of order) {
      const startedAt = Date.now();
      try {
        const result = provider === 'grok'
          ? await this.synthesizeWithGrok(text, input.voice, language)
          : await this.synthesizeWithGemini(text, input.voice, language);
        this.logger.log(`TTS provider=${provider} status=200 bytes=${result.audio.length} durationMs=${Date.now() - startedAt}`);
        return { ...result, provider };
      } catch (error) {
        lastError = error;
        const status = typeof error === 'object' && error !== null && 'status' in error
          ? String((error as { status?: unknown }).status ?? 'unknown')
          : 'unknown';
        const detail = error instanceof Error ? error.message : String(error);
        this.logger.error(`TTS provider=${provider} status=${status} error=${detail.slice(0, 1200)} durationMs=${Date.now() - startedAt}`);
      }
    }

    const detail = lastError instanceof Error ? lastError.message : '';
    const status = typeof lastError === 'object' && lastError !== null && 'status' in lastError
      ? Number((lastError as { status?: unknown }).status)
      : 0;
    const configurationError = /sozlanmagan|service account|private_key|client_email|GOOGLE_CLOUD_PROJECT/i.test(detail);
    const userMessage = configurationError
      ? 'Ovoz xizmati sozlanmagan. Railway’dagi Grok kaliti va Google Cloud autentifikatsiyasini tekshiring.'
      : status === 401 || status === 403
        ? `Ovoz provayderiga kirish rad etildi (HTTP ${status}). Kalit va ruxsatlarni tekshiring.`
        : status === 429
          ? 'Ovoz yaratish limiti vaqtincha tugadi. Birozdan keyin qayta urinib ko‘ring.'
          : status >= 500
            ? `Ovoz provayderi vaqtincha ishlamayapti (HTTP ${status}). Qayta urinib ko‘ring.`
            : status > 0
              ? `Ovoz so‘rovi bajarilmadi (HTTP ${status}). Qayta urinib ko‘ring.`
              : 'Ovoz xizmatiga ulanishda xatolik. Internet va Railway sozlamalarini tekshirib, qayta urinib ko‘ring.';
    throw new ServiceUnavailableException(userMessage);
  }

  private async synthesizeWithGrok(
    text: string,
    voice: string | undefined,
    language: TtsLanguage,
  ): Promise<{ audio: Buffer; mimeType: string }> {
    const apiKey = this.config.get<string>('XAI_API_KEY');
    if (!apiKey) throw new Error('XAI_API_KEY sozlanmagan');
    const response = await fetch('https://api.x.ai/v1/tts', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        text,
        voice_id: voice || this.config.get<string>('XAI_TTS_VOICE') || 'eve',
        // Uzbek is not in Grok's published language list; auto-detection is the
        // least destructive fallback and keeps the original Uzbek transcript.
        language: language === 'uz' ? 'auto' : language,
      }),
      signal: AbortSignal.timeout(60_000),
    });
    if (!response.ok) {
      const body = await response.text().catch(() => '');
      const error = new Error(`Grok HTTP ${response.status}: ${body.slice(0, 1000)}`) as Error & { status?: number };
      error.status = response.status;
      throw error;
    }
    const audio = Buffer.from(await response.arrayBuffer());
    if (!audio.length) throw new Error('Grok bo‘sh audio qaytardi');
    return { audio, mimeType: 'audio/mpeg' };
  }

  private async getGoogleAccessToken(): Promise<{ token: string; projectId: string }> {
    const rawCredentials = this.config.get<string>('GOOGLE_SERVICE_ACCOUNT_JSON');
    if (!rawCredentials) throw new Error('GOOGLE_SERVICE_ACCOUNT_JSON sozlanmagan');
    let credentials: {
      client_email?: string;
      private_key?: string;
      token_uri?: string;
      project_id?: string;
    };
    try {
      credentials = JSON.parse(rawCredentials);
    } catch {
      throw new Error('GOOGLE_SERVICE_ACCOUNT_JSON noto‘g‘ri JSON formatida');
    }
    if (!credentials.client_email || !credentials.private_key) {
      throw new Error('Google service account ichida client_email yoki private_key yo‘q');
    }
    const projectId = this.config.get<string>('GOOGLE_CLOUD_PROJECT') || credentials.project_id;
    if (!projectId) throw new Error('GOOGLE_CLOUD_PROJECT sozlanmagan');

    const tokenUri = credentials.token_uri || 'https://oauth2.googleapis.com/token';
    const now = Math.floor(Date.now() / 1000);
    const encode = (value: string) => Buffer.from(value).toString('base64url');
    const unsigned = [
      encode(JSON.stringify({ alg: 'RS256', typ: 'JWT' })),
      encode(JSON.stringify({
        iss: credentials.client_email,
        scope: 'https://www.googleapis.com/auth/cloud-platform',
        aud: tokenUri,
        iat: now,
        exp: now + 3600,
      })),
    ].join('.');
    const signer = createSign('RSA-SHA256');
    signer.update(unsigned);
    signer.end();
    const assertion = `${unsigned}.${signer.sign(credentials.private_key).toString('base64url')}`;

    const tokenResponse = await fetch(tokenUri, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
        assertion,
      }).toString(),
      signal: AbortSignal.timeout(20_000),
    });
    const tokenBody = await tokenResponse.json().catch(() => ({})) as {
      access_token?: string;
      error_description?: string;
      error?: string;
    };
    if (!tokenResponse.ok || !tokenBody.access_token) {
      const error = new Error(`Google OAuth HTTP ${tokenResponse.status}: ${tokenBody.error_description || tokenBody.error || 'token olinmadi'}`) as Error & { status?: number };
      error.status = tokenResponse.status;
      throw error;
    }
    return { token: tokenBody.access_token, projectId };
  }

  private async synthesizeWithGemini(
    text: string,
    voice: string | undefined,
    language: TtsLanguage,
  ): Promise<{ audio: Buffer; mimeType: string }> {
    const { token, projectId } = await this.getGoogleAccessToken();
    const model = this.config.get<string>('GEMINI_TTS_MODEL') || 'gemini-3.8-flash-tts';
    const location = this.config.get<string>('GEMINI_TTS_LOCATION') || 'global';
    const host = location === 'us'
      ? 'https://aiplatform.us.rep.googleapis.com'
      : location === 'eu'
        ? 'https://aiplatform.eu.rep.googleapis.com'
        : 'https://aiplatform.googleapis.com';
    const response = await fetch(
      `${host}/v1/projects/${encodeURIComponent(projectId)}/locations/${encodeURIComponent(location)}/publishers/google/models/${encodeURIComponent(model)}:generateContent`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          contents: [{
            role: 'user',
            parts: [{
              text,
              speechMetadata: {
                style: language === 'uz'
                  ? 'Speak clearly in natural Northern Uzbek, using Uzbek Latin pronunciation. Warm, patient female classroom teacher. Read the exact text without translating or adding words.'
                  : language === 'ru'
                    ? 'Speak clearly in natural Russian with a calm, patient female teacher voice. Read the exact text without translating or adding words.'
                    : 'Speak clearly in natural English with a calm, patient female teacher voice. Read the exact text without translating or adding words.',
              },
            }],
          }],
          generationConfig: {
            responseModalities: ['AUDIO'],
            speechConfig: { voiceConfig: { voice: voice || 'Kore' } },
          },
        }),
        signal: AbortSignal.timeout(60_000),
      },
    );
    const body = await response.json().catch(() => ({})) as {
      candidates?: Array<{ content?: { parts?: Array<{ inlineData?: { data?: string; mimeType?: string } }> } }>;
      error?: { message?: string; status?: string };
    };
    if (!response.ok) {
      const error = new Error(`Gemini HTTP ${response.status}: ${body.error?.message || JSON.stringify(body).slice(0, 1000)}`) as Error & { status?: number };
      error.status = response.status;
      throw error;
    }
    const part = body.candidates?.[0]?.content?.parts?.find((item) => item.inlineData?.data);
    if (!part?.inlineData?.data) throw new Error('Gemini audio ma’lumotini qaytarmadi');
    const audio = Buffer.from(part.inlineData.data, 'base64');
    if (!audio.length) throw new Error('Gemini bo‘sh audio qaytardi');
    return { audio, mimeType: part.inlineData.mimeType || 'audio/wav' };
  }
}
