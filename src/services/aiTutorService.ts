
import { API_BASE_URL, apiFetch, getToken } from './authService';
import { File as ExpoFile, Paths, UploadType } from 'expo-file-system';
import { Platform } from 'react-native';

export interface AiTutorMessage {
  id: string;
  userId: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
}

interface AiTutorChatResponse {
  userMessage: AiTutorMessage;
  assistantMessage: AiTutorMessage;
  usage?: { limit: number | null; remaining: number | null; used: number | null };
}

interface AiTutorHistoryResponse {
  messages: AiTutorMessage[];
}

export interface AiTutorTopicContext {
  subjectId: string;
  subjectName: string;
  topicId: string;
  topicName: string;
  topicDescription?: string;
}

async function tutorRequest<T>(
  endpoint: string,
  options: RequestInit = {},
): Promise<T> {
  const token = await getToken();

  if (!token) {
    throw new Error('Tizimga qayta kirishingiz kerak');
  }

  const requestUrl = `${API_BASE_URL}${endpoint}`;
  const method = (options.method || 'GET').toUpperCase();
  console.log('[AI Tutor API] Request:', {
    url: requestUrl,
    method,
    hasAuthorization: true,
    bodyLength: typeof options.body === 'string' ? options.body.length : undefined,
  });

  let response: Response;
  try {
    response = await apiFetch(requestUrl, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
        ...options.headers,
      },
    });
  } catch (networkError) {
    console.error('[AI Tutor API] Network failure:', {
      url: requestUrl,
      method,
      error: networkError,
      errorName: networkError instanceof Error ? networkError.name : typeof networkError,
      errorMessage: networkError instanceof Error ? networkError.message : String(networkError),
      errorStack: networkError instanceof Error ? networkError.stack : undefined,
    });
    throw networkError;
  }

  const responseText = await response.text().catch((readError) => {
    console.error('[AI Tutor API] Response body read failed:', readError);
    return '';
  });
  let data: Record<string, unknown> = {};
  try {
    data = responseText ? JSON.parse(responseText) as Record<string, unknown> : {};
  } catch (parseError) {
    console.error('[AI Tutor API] Invalid JSON response:', {
      url: requestUrl,
      status: response.status,
      responseText: responseText.slice(0, 3000),
      error: parseError,
    });
  }

  console.log('[AI Tutor API] Response:', {
    url: requestUrl,
    status: response.status,
    ok: response.ok,
    body: response.ok ? '[success body omitted]' : responseText.slice(0, 3000),
  });

  if (!response.ok) {
    const serverMessage = typeof data.message === 'string' ? data.message : '';
    const statusMessage = response.status === 401 || response.status === 403
      ? 'Hisobga kirish muddati tugagan. Qayta kiring.'
      : response.status === 429
        ? 'AI Ustoz so‘rovlari limiti tugagan yoki navbat band. Birozdan keyin urinib ko‘ring.'
        : response.status >= 500
          ? `AI serverida vaqtinchalik xatolik yuz berdi (HTTP ${response.status}).`
          : `AI so‘rovi bajarilmadi (HTTP ${response.status}).`;
    const requestError = new Error(serverMessage || statusMessage) as Error & {
      status?: number;
      responseBody?: string;
      requestUrl?: string;
    };
    requestError.status = response.status;
    requestError.responseBody = responseText.slice(0, 3000);
    requestError.requestUrl = requestUrl;
    throw requestError;
  }

  if (!responseText) {
    throw new Error('AI serveri bo‘sh javob qaytardi. Qayta urinib ko‘ring.');
  }
  if (Object.keys(data).length === 0) {
    throw new Error('AI serveridan javob formati noto‘g‘ri keldi. Qayta urinib ko‘ring.');
  }
  return data as T;
}

function waitWithAbort(milliseconds: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) return Promise.reject(new Error('So‘rov bekor qilindi.'));
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, milliseconds);
    const onAbort = () => {
      clearTimeout(timeout);
      signal?.removeEventListener('abort', onAbort);
      reject(new Error('So‘rov bekor qilindi.'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

async function waitForTutorJob(jobId: string, signal?: AbortSignal): Promise<AiTutorChatResponse> {
  if (!jobId.trim()) throw new Error('AI navbat identifikatori kelmadi. Qayta urinib ko‘ring.');

  // AI Tutor may use provider fallbacks and queue retries. Keep polling long enough
  // for those retries, and tolerate short mobile-network interruptions.
  let consecutivePollErrors = 0;
  for (let attempt = 0; attempt < 150; attempt += 1) {
    await waitWithAbort(3000, signal);
    let status: {
      status: 'queued' | 'active' | 'completed' | 'failed';
      result?: AiTutorChatResponse;
      error?: string;
    };
    try {
      status = await tutorRequest<{
        status: 'queued' | 'active' | 'completed' | 'failed';
        result?: AiTutorChatResponse;
        error?: string;
      }>(`/api/ai/jobs/${encodeURIComponent(jobId)}`, { signal });
      consecutivePollErrors = 0;
    } catch {
      if (signal?.aborted) throw new Error('So‘rov bekor qilindi.');
      consecutivePollErrors += 1;
      if (consecutivePollErrors > 5) {
        throw new Error('AI javobini tekshirishda aloqa uzildi. Internetni tekshirib, qayta urinib ko‘ring.');
      }
      await waitWithAbort(Math.min(1000 * consecutivePollErrors, 4000), signal);
      continue;
    }
    if (status.status === 'completed' && status.result) return status.result;
    if (status.status === 'failed') throw new Error(status.error || 'AI Ustoz javob bera olmadi.');
  }
  throw new Error('AI Ustoz javob tayyorlash uchun ko‘proq vaqt sarfladi. Birozdan keyin tarixni yangilang.');
}

export async function sendTutorMessage(
  message: string,
  signal?: AbortSignal,
  language: 'uz' | 'ru' | 'en' = 'uz',
  topicContext?: AiTutorTopicContext,
): Promise<AiTutorChatResponse> {
  const queued = await tutorRequest<AiTutorChatResponse & { status?: 'queued' | 'active' | 'completed'; jobId?: string; result?: AiTutorChatResponse }>('/api/ai/tutor/chat', {
    method: 'POST',
    signal,
    body: JSON.stringify({
      message: message.trim(),
      language,
      tutorMode: topicContext ? 'topic' : 'general',
      ...(topicContext ?? {}),
    }),
  });
  if (queued.status === 'queued' || queued.status === 'active') {
    return waitForTutorJob(queued.jobId || '', signal);
  }
  if (queued.status === 'completed' && queued.result) return queued.result;
  return queued;
}

export async function getTutorHistory(
  signal?: AbortSignal,
  topicContext?: Pick<AiTutorTopicContext, 'subjectId' | 'topicId'>,
): Promise<AiTutorMessage[]> {
  const query = topicContext
    ? `?mode=topic&subjectId=${encodeURIComponent(topicContext.subjectId)}&topicId=${encodeURIComponent(topicContext.topicId)}`
    : '?mode=general';
  const result = await tutorRequest<AiTutorHistoryResponse>(
    `/api/ai/tutor/history${query}`,
    {
      method: 'GET',
      signal,
    },
  );

  return result.messages;
}


export async function transcribeTutorAudio(uri: string, language: 'uz' | 'ru' | 'en' = 'uz') {
  const token = await getToken();
  if (!token) throw new Error('Tizimga qayta kirishingiz kerak.');
  if (!uri) throw new Error('Ovoz yozuvi topilmadi.');
  let status = 0;
  let body = '{}';
  if (Platform.OS === 'web') {
    const audioResponse = await fetch(uri);
    if (!audioResponse.ok) throw new Error('Ovoz yozuvini o‘qib bo‘lmadi.');
    const form = new FormData(); form.append('file', await audioResponse.blob(), 'voice.webm'); form.append('language', language);
    const response = await fetch(`${API_BASE_URL}/api/ai/tutor/transcribe`, { method: 'POST', headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' }, body: form });
    status = response.status; body = await response.text();
  } else {
    const file = new ExpoFile(uri);
    if (!file.exists || file.size <= 0) throw new Error('Ovoz yozuvi bo‘sh. Qayta yozib ko‘ring.');
    const response = await file.upload(`${API_BASE_URL}/api/ai/tutor/transcribe`, {
      httpMethod: 'POST', uploadType: UploadType.MULTIPART, fieldName: 'file',
      mimeType: 'audio/mp4', headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' }, parameters: { language },
    });
    status = response.status; body = response.body || '{}';
  }
  const data = JSON.parse(body) as { text?: string; message?: string };
  if (status < 200 || status >= 300) throw new Error(data.message || 'Ovozni matnga aylantirib bo‘lmadi.');
  if (!data.text?.trim()) throw new Error('Ovozdan matn aniqlanmadi. Qayta urinib ko‘ring.');
  return data.text.trim();
}

let tutorSpeechFileSequence = 0;

export async function getTutorSpeech(
  text: string,
  language: 'uz' | 'ru' | 'en' = 'uz',
  signal?: AbortSignal,
): Promise<{ uri: string; mimeType: string; cleanup: () => void }> {
  const token = await getToken();
  if (!token) throw new Error('Tizimga qayta kirishingiz kerak.');
  const response = await apiFetch(`${API_BASE_URL}/api/ai/tts`, {
    method: 'POST',
    signal,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ text, language }),
  });
  if (!response.ok) {
    const responseText = await response.text().catch(() => '');
    let message = '';
    try {
      const data = JSON.parse(responseText) as { message?: string };
      message = typeof data.message === 'string' ? data.message : '';
    } catch {
      message = responseText.slice(0, 240);
    }
    const statusMessage = response.status === 401 || response.status === 403
      ? 'Hisobga kirish muddati tugagan. Qayta kiring.'
      : response.status === 429
        ? 'Ovoz yaratish limiti tugadi. Birozdan keyin qayta urinib ko‘ring.'
        : response.status >= 500
          ? `Ovoz serverida xatolik yuz berdi (HTTP ${response.status}).`
          : `Ovoz so‘rovi bajarilmadi (HTTP ${response.status}).`;
    throw new Error(message || statusMessage);
  }
  const mimeType = response.headers.get('content-type')?.toLowerCase().includes('wav')
    ? 'audio/wav'
    : 'audio/mpeg';
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (!bytes.length) throw new Error('Ovoz serveri bo‘sh audio qaytardi.');
  tutorSpeechFileSequence += 1;
  const extension = mimeType === 'audio/wav' ? 'wav' : 'mp3';
  const file = new ExpoFile(Paths.cache, `zukkolab-tutor-${Date.now()}-${tutorSpeechFileSequence}.${extension}`);
  await file.write(bytes);
  if (!file.exists || file.size <= 0) throw new Error('Ovoz faylini telefonga saqlab bo‘lmadi.');
  return {
    uri: file.uri,
    mimeType,
    cleanup: () => {
      try { if (file.exists) file.delete(); } catch { /* Cache cleanup is best effort. */ }
    },
  };
}

export async function completeTutorTopicLesson(input: Pick<AiTutorTopicContext, 'subjectId' | 'topicId'>) {
  return tutorRequest<{ status: 'completed' }>('/api/ai/tutor/topic/complete', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function generateTutorLessonNotes(input: { subjectName: string; topicName: string; topicDescription: string; conversation: string; language?: 'uz' | 'ru' | 'en' }) {
  return tutorRequest<{ content: string }>('/api/ai/tutor/lesson-notes', { method: 'POST', body: JSON.stringify(input) });
}
