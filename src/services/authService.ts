import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { API_BASE_URL, apiFetch } from '../config/api';

export { API_BASE_URL, apiFetch };

export class AuthRequestError extends Error {
  constructor(message: string, public readonly status: number) {
    super(message);
    this.name = 'AuthRequestError';
  }
}

const TOKEN_KEY = 'quiz_arena_access_token';
const REFRESH_TOKEN_KEY = 'quiz_arena_refresh_token';
const TOKEN_EXPIRY_KEY = 'quiz_arena_access_token_expires_at';
let refreshInFlight: Promise<string | null> | null = null;

export interface AuthUser {
  id: string;
  displayName: string;
  username: string;
  email: string | null;
  phoneNumber?: string | null;
  phoneVerified?: boolean;
  emailVerified?: boolean;
  role: 'user' | 'admin';
  status: 'active' | 'blocked';
  xp: number;
  zcBalance?: number;
  level: number;
  rankPoints?: number;
  rankTier?: string;
  avatarUrl: string | null;
  bio: string | null;
  profileFrame: string | null;
  profileBackground: string | null;
  avatarDecoration: string | null;
  profileBadge?: string | null;
  createdAt?: string;
}

export interface AuthResponse {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  refreshExpiresIn: number;
  user: AuthUser;
}

export interface UpdateProfileInput {
  displayName?: string;
  username?: string;
  bio?: string | null;
  avatarUrl?: string | null;
  avatarDecoration?: string | null;
  profileFrame?: string | null;
  profileBackground?: string | null;
  profileBadge?: string | null;
}

async function request<T>(
  endpoint: string,
  options: RequestInit = {},
): Promise<T> {
  const response = await apiFetch(`${API_BASE_URL}${endpoint}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...options.headers,
    },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new AuthRequestError(
      typeof data.message === 'string'
        ? data.message
        : 'Server bilan aloqa qilishda xatolik',
      response.status,
    );
  }
  return data as T;
}

export async function saveAuthTokens(result: AuthResponse): Promise<void> {
  await saveToken(result.accessToken, result.expiresIn);
  await saveRefreshToken(result.refreshToken);
}

async function persistAuth(result: AuthResponse): Promise<AuthResponse> {
  await saveAuthTokens(result);
  return result;
}

export async function registerUser(input: {
  displayName: string;
  username: string;
  email?: string;
  password: string;
}): Promise<AuthResponse> {
  return persistAuth(await request<AuthResponse>('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify(input),
  }));
}

export async function requestEmailVerification(email: string): Promise<{ message: string }> {
  return request('/api/auth/email/verification/request', {
    method: 'POST',
    body: JSON.stringify({ email }),
  });
}

export async function verifyEmailUser(email: string, code: string): Promise<AuthResponse> {
  return persistAuth(await request<AuthResponse>('/api/auth/email/verify', {
    method: 'POST',
    body: JSON.stringify({ email, code }),
  }));
}

export async function requestEmailPasswordReset(email: string): Promise<{ message: string }> {
  return request('/api/auth/email/password-reset/request', {
    method: 'POST',
    body: JSON.stringify({ email }),
  });
}

export async function resetPasswordWithEmail(input: {
  email: string;
  code: string;
  newPassword: string;
}): Promise<{ message: string }> {
  return request('/api/auth/email/password-reset', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function loginUser(input: {
  username: string;
  password: string;
}): Promise<AuthResponse> {
  return persistAuth(await request<AuthResponse>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify(input),
  }));
}

export async function requestPhoneOtp(
  phoneNumber: string,
  purpose: 'register' | 'password-reset' | 'phone-login',
): Promise<{ message: string }> {
  const endpoint = purpose === 'register'
    ? '/api/auth/phone/register/request-otp'
    : purpose === 'password-reset'
      ? '/api/auth/phone/password-reset/request-otp'
      : '/api/auth/phone/login/request-otp';
  return request(endpoint, {
    method: 'POST',
    body: JSON.stringify({ phoneNumber }),
  });
}

export async function registerWithPhoneUser(input: {
  phoneNumber: string;
  code: string;
  displayName: string;
  username: string;
  email?: string;
  password: string;
}): Promise<AuthResponse> {
  return persistAuth(await request<AuthResponse>('/api/auth/phone/register', {
    method: 'POST',
    body: JSON.stringify(input),
  }));
}

export async function loginWithPhoneUser(input: {
  phoneNumber: string;
  code: string;
}): Promise<AuthResponse> {
  return persistAuth(await request<AuthResponse>('/api/auth/phone/login', {
    method: 'POST',
    body: JSON.stringify(input),
  }));
}

export async function resetPasswordWithPhone(input: {
  phoneNumber: string;
  code: string;
  newPassword: string;
}): Promise<{ message: string }> {
  return request('/api/auth/phone/password-reset', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function exchangeTelegramCode(code: string): Promise<AuthResponse> {
  return persistAuth(await request<AuthResponse>('/api/auth/telegram/exchange', {
    method: 'POST',
    body: JSON.stringify({ code }),
  }));
}

export async function exchangeGoogleCode(code: string): Promise<AuthResponse> {
  return persistAuth(await request<AuthResponse>('/api/auth/google/exchange', {
    method: 'POST',
    body: JSON.stringify({ code }),
  }));
}


export async function requestPhoneLinkOtp(phoneNumber: string): Promise<{ message: string }> {
  const token = await getToken();
  if (!token) throw new Error('Avval hisobingizga kiring');
  return request('/api/auth/phone/link/request-otp', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify({ phoneNumber }),
  });
}

export async function linkPhoneNumber(input: {
  phoneNumber: string;
  code: string;
}): Promise<AuthUser> {
  const token = await getToken();
  if (!token) throw new Error('Avval hisobingizga kiring');
  return request<AuthUser>('/api/auth/phone/link', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify(input),
  });
}

export interface AuthSession {
  id: string;
  createdAt: string;
  expiresAt: string;
}

export async function getAuthSessions(): Promise<AuthSession[]> {
  const token = await getToken();
  if (!token) throw new Error('Kirish tokeni topilmadi');
  return request<AuthSession[]>('/api/auth/sessions', {
    method: 'GET',
    headers: { Authorization: `Bearer ${token}` },
  });
}

export async function revokeAuthSession(sessionId: string): Promise<void> {
  const token = await getToken();
  if (!token) throw new Error('Kirish tokeni topilmadi');
  await request<void>(`/api/auth/sessions/${encodeURIComponent(sessionId)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
}

export async function revokeAllAuthSessions(): Promise<void> {
  const token = await getToken();
  if (!token) throw new Error('Kirish tokeni topilmadi');
  await request<void>('/api/auth/logout-all', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  });
}

export async function requestAccountDeletionCode(): Promise<{ channel: 'email' | 'phone' | 'telegram'; destination: string; expiresInSeconds: number; message: string; botUrl?: string; requiresBotStart?: boolean }> {
  const token = await getToken();
  if (!token) throw new Error('Avval akkauntingizga kiring');
  return request('/api/auth/account-deletion/code', { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify({}) });
}

export async function deleteAccountPermanently(code: string): Promise<{ deleted: boolean; message: string }> {
  const token = await getToken();
  if (!token) throw new Error('Kirish muddati tugagan. Qayta kiring.');
  return request('/api/auth/account', { method: 'DELETE', headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify({ code }) });
}

export async function getCurrentUser(): Promise<AuthUser> {
  const token = await getToken();
  if (!token) throw new Error('Kirish tokeni topilmadi');
  return request<AuthUser>('/api/auth/me', {
    method: 'GET',
    headers: { Authorization: `Bearer ${token}` },
  });
}

export async function updateCurrentUser(
  input: UpdateProfileInput,
): Promise<AuthUser> {
  const token = await getToken();
  if (!token) throw new Error('Kirish tokeni topilmadi');
  return request<AuthUser>('/api/auth/profile', {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify(input),
  });
}

function getWebSessionStorage() {
  if (Platform.OS !== 'web') return null;
  try {
    // Keep the login across browser tabs and full browser restarts.
    return globalThis.localStorage;
  } catch {
    return null;
  }
}

async function getStoredValue(key: string): Promise<string | null> {
  if (Platform.OS === 'web') return getWebSessionStorage()?.getItem(key) ?? null;
  return SecureStore.getItemAsync(key);
}

async function setStoredValue(key: string, value: string): Promise<void> {
  if (Platform.OS === 'web') {
    const storage = getWebSessionStorage();
    if (!storage) throw new Error('Brauzer sessiyasi uchun xotira mavjud emas.');
    storage.setItem(key, value);
    return;
  }
  await SecureStore.setItemAsync(key, value);
}

async function clearStoredTokens(): Promise<void> {
  if (Platform.OS === 'web') {
    const storage = getWebSessionStorage();
    storage?.removeItem(TOKEN_KEY);
    storage?.removeItem(REFRESH_TOKEN_KEY);
    storage?.removeItem(TOKEN_EXPIRY_KEY);
    return;
  }
  await Promise.all([
    SecureStore.deleteItemAsync(TOKEN_KEY),
    SecureStore.deleteItemAsync(REFRESH_TOKEN_KEY),
    SecureStore.deleteItemAsync(TOKEN_EXPIRY_KEY),
  ]);
}

export async function saveToken(token: string, expiresInSeconds?: number): Promise<void> {
  await setStoredValue(TOKEN_KEY, token);
  if (expiresInSeconds && Number.isFinite(expiresInSeconds) && expiresInSeconds > 0) {
    await setStoredValue(TOKEN_EXPIRY_KEY, String(Date.now() + expiresInSeconds * 1000));
  }
}

export async function saveRefreshToken(token: string): Promise<void> {
  await setStoredValue(REFRESH_TOKEN_KEY, token);
}

export async function getRefreshToken(): Promise<string | null> {
  return getStoredValue(REFRESH_TOKEN_KEY);
}

async function refreshAccessToken(): Promise<string | null> {
  if (refreshInFlight) return refreshInFlight;
  refreshInFlight = (async () => {
    const refreshToken = await getRefreshToken();
    if (!refreshToken) return null;
    try {
      const response = await apiFetch(`${API_BASE_URL}/api/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        // Only a definitive auth rejection means the refresh credential is invalid.
        // Keep tokens on server errors so a temporary outage cannot sign the user out.
        if (response.status === 400 || response.status === 401 || response.status === 403) {
          await clearStoredTokens();
        }
        return null;
      }
      if (typeof result.accessToken !== 'string' || typeof result.refreshToken !== 'string') {
        return null;
      }
      await saveToken(result.accessToken, Number(result.expiresIn));
      await saveRefreshToken(result.refreshToken);
      return result.accessToken as string;
    } catch {
      // Keep credentials on transient network failures so the user can retry.
      return null;
    }
  })();
  try {
    return await refreshInFlight;
  } finally {
    refreshInFlight = null;
  }
}

export async function getToken(): Promise<string | null> {
  const token = await getStoredValue(TOKEN_KEY);
  if (!token) return null;
  const expiresAt = Number(await getStoredValue(TOKEN_EXPIRY_KEY));
  if (Number.isFinite(expiresAt) && expiresAt > 0 && expiresAt <= Date.now() + 60_000) {
    const refreshedToken = await refreshAccessToken();
    if (refreshedToken) return refreshedToken;

    const [remainingToken, remainingRefreshToken] = await Promise.all([
      getStoredValue(TOKEN_KEY),
      getRefreshToken(),
    ]);
    if (remainingRefreshToken) {
      // Refresh failed without a definitive auth rejection (for example, a
      // timeout or 5xx). Stop session restoration and preserve both tokens.
      throw new AuthRequestError('Server bilan vaqtincha aloqa yo‘q. Qayta urinib ko‘ring.', 503);
    }
    return remainingToken;
  }
  return token;
}

export async function removeToken(): Promise<void> {
  const refreshToken = await getRefreshToken();
  if (refreshToken) {
    try {
      await apiFetch(`${API_BASE_URL}/api/auth/logout`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken }),
      });
    } catch {
      // Local logout must still complete when the server is unavailable.
    }
  }
  await clearStoredTokens();
}

export async function createTelegramBotAuthSession(): Promise<{ sessionId: string; botUrl: string; expiresIn: number }> {
  return request('/api/auth/telegram/bot/session', { method: 'POST', body: JSON.stringify({}) });
}

export async function verifyTelegramBotAuthCode(sessionId: string, code: string): Promise<AuthResponse> {
  return request<AuthResponse>('/api/auth/telegram/bot/verify', {
    method: 'POST', body: JSON.stringify({ sessionId, code }),
  });
}
