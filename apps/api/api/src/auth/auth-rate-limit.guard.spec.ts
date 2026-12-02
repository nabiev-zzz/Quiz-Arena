import { AuthRateLimitGuard } from './auth-rate-limit.guard';

describe('AuthRateLimitGuard', () => {
  let guard: AuthRateLimitGuard;

  const makeContext = (path: string, ip = '203.0.113.10') => ({
    switchToHttp: () => ({
      getRequest: () => ({ path, ip, socket: { remoteAddress: ip } }),
    }),
  }) as any;

  beforeEach(async () => {
    guard = new AuthRateLimitGuard({
      get: () => undefined,
    } as any);
    await guard.onModuleInit();
  });

  afterEach(async () => {
    await guard.onModuleDestroy();
  });

  it('does not rate-limit non-auth routes', async () => {
    await expect(guard.canActivate(makeContext('/api/health'))).resolves.toBe(true);
  });

  it('allows requests below the general auth limit', async () => {
    for (let i = 0; i < 120; i += 1) {
      await expect(guard.canActivate(makeContext('/api/auth/me'))).resolves.toBe(true);
    }
  });

  it('blocks requests after the general auth limit', async () => {
    for (let i = 0; i < 120; i += 1) {
      await guard.canActivate(makeContext('/api/auth/me'));
    }
    await expect(guard.canActivate(makeContext('/api/auth/me'))).rejects.toMatchObject({
      status: 429,
    });
  });

  it('applies a stricter limit to OTP requests', async () => {
    const path = '/api/auth/phone/register/request-otp';
    for (let i = 0; i < 8; i += 1) {
      await expect(guard.canActivate(makeContext(path))).resolves.toBe(true);
    }
    await expect(guard.canActivate(makeContext(path))).rejects.toMatchObject({
      status: 429,
    });
  });

  it('limits public account-deletion code requests by client IP', async () => {
    const path = '/api/auth/account-deletion/web-code';
    for (let i = 0; i < 5; i += 1) {
      await expect(guard.canActivate(makeContext(path))).resolves.toBe(true);
    }
    await expect(guard.canActivate(makeContext(path))).rejects.toMatchObject({ status: 429 });
  });

  it('limits account-deletion confirmation attempts by client IP', async () => {
    const path = '/api/auth/account-deletion/web';
    for (let i = 0; i < 10; i += 1) {
      await expect(guard.canActivate(makeContext(path))).resolves.toBe(true);
    }
    await expect(guard.canActivate(makeContext(path))).rejects.toMatchObject({ status: 429 });
  });

  it.each([
    '/api/auth/register',
    '/api/auth/google/start',
    '/api/auth/google/callback',
    '/api/auth/telegram/start',
    '/api/auth/telegram/callback',
  ])('applies the authentication-attempt limit to %s', async (path) => {
    const ip = path.includes('google') ? '198.51.100.21' : path.includes('telegram') ? '198.51.100.22' : '198.51.100.23';
    for (let i = 0; i < 20; i += 1) {
      await expect(guard.canActivate(makeContext(path, ip))).resolves.toBe(true);
    }
    await expect(guard.canActivate(makeContext(path, ip))).rejects.toMatchObject({ status: 429 });
  });

  it('keeps separate client IP counters', async () => {
    const path = '/api/auth/telegram/bot/session';
    for (let i = 0; i < 10; i += 1) {
      await guard.canActivate(makeContext(path, '203.0.113.10'));
    }
    await expect(guard.canActivate(makeContext(path, '203.0.113.11'))).resolves.toBe(true);
  });
});
