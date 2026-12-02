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
      await expect(guard.canActivate(makeContext('/api/auth/login'))).resolves.toBe(true);
    }
  });

  it('blocks requests after the general auth limit', async () => {
    for (let i = 0; i < 120; i += 1) {
      await guard.canActivate(makeContext('/api/auth/login'));
    }
    await expect(guard.canActivate(makeContext('/api/auth/login'))).rejects.toMatchObject({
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

  it('keeps separate client IP counters', async () => {
    const path = '/api/auth/telegram/bot/session';
    for (let i = 0; i < 10; i += 1) {
      await guard.canActivate(makeContext(path, '203.0.113.10'));
    }
    await expect(guard.canActivate(makeContext(path, '203.0.113.11'))).resolves.toBe(true);
  });
});
