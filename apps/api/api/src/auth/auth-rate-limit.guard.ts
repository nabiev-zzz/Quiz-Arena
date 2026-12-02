import {
  CanActivate,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';
import { createHash } from 'node:crypto';

type LimitRule = { bucket: string; limit: number; ttlMs: number };

const REDIS_INCREMENT_SCRIPT = `
local count = redis.call('INCR', KEYS[1])
if count == 1 then
  redis.call('PEXPIRE', KEYS[1], ARGV[1])
end
local ttl = redis.call('PTTL', KEYS[1])
return { count, ttl }
`;

@Injectable()
export class AuthRateLimitGuard implements CanActivate, OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(AuthRateLimitGuard.name);
  private redis: Redis | null = null;
  private readonly localCounters = new Map<string, { count: number; resetAt: number }>();

  constructor(private readonly config: ConfigService) {}

  async onModuleInit(): Promise<void> {
    const redisUrl = this.config.get<string>('REDIS_URL')?.trim()
      || this.config.get<string>('VALKEY_URL')?.trim();
    const host = this.config.get<string>('VALKEY_HOST')?.trim();

    if (!redisUrl && !host) {
      this.logger.warn('Redis sozlanmagan; auth rate limit faqat shu API nusxasining xotirasida ishlaydi. Production uchun REDIS_URL/VALKEY_URL tavsiya qilinadi.');
      return;
    }

    this.redis = redisUrl
      ? new Redis(redisUrl, { lazyConnect: true, maxRetriesPerRequest: 1, enableReadyCheck: true })
      : new Redis({
          host,
          port: Number(this.config.get<string>('VALKEY_PORT') || 6379),
          password: this.config.get<string>('VALKEY_PASSWORD') || undefined,
          lazyConnect: true,
          maxRetriesPerRequest: 1,
          enableReadyCheck: true,
        });
    this.redis.on('error', (error) => this.logger.error(`Rate-limit Redis xatosi: ${error.message}`));
    try {
      await this.redis.connect();
      await this.redis.ping();
      this.logger.log('Auth rate limit Redis bilan ishlashga tayyor');
    } catch (error) {
      this.redis.disconnect();
      this.redis = null;
      throw new Error('Auth rate limiting uchun sozlangan Redis mavjud emas.', { cause: error });
    }
  }

  async onModuleDestroy(): Promise<void> {
    if (this.redis?.status === 'ready') await this.redis.quit();
    else this.redis?.disconnect();
    this.redis = null;
  }

  private getRules(path: string): LimitRule[] {
    const rules: LimitRule[] = [{ bucket: 'auth-all', limit: 120, ttlMs: 60_000 }];
    if (/\/(?:request-otp|verification\/request|password-reset\/request)$/.test(path)) {
      rules.push({ bucket: 'otp-send', limit: 8, ttlMs: 15 * 60_000 });
    }
    if (/\/(?:register|login|phone\/login|google|google\/start|google\/callback|google\/exchange|telegram\/start|telegram\/callback|telegram\/exchange|telegram\/bot\/verify|email\/verify|phone\/register|phone\/password-reset|email\/password-reset|refresh)$/.test(path)) {
      rules.push({ bucket: 'auth-attempt', limit: 20, ttlMs: 60_000 });
    }
    if (/\/telegram\/bot\/session$/.test(path)) {
      rules.push({ bucket: 'telegram-session', limit: 10, ttlMs: 15 * 60_000 });
    }
    if (path.endsWith('/account-deletion/web-code') || path.endsWith('/account-deletion/code')) {
      rules.push({ bucket: 'account-deletion-send', limit: 5, ttlMs: 15 * 60_000 });
    }
    if (path.endsWith('/account-deletion/web') || path.endsWith('/account')) {
      rules.push({ bucket: 'account-deletion-confirm', limit: 10, ttlMs: 15 * 60_000 });
    }
    return rules;
  }

  private async consume(key: string, rule: LimitRule): Promise<{ count: number; ttlMs: number }> {
    if (this.redis) {
      const result = await this.redis.eval(
        REDIS_INCREMENT_SCRIPT,
        1,
        key,
        String(rule.ttlMs),
      ) as [number, number];
      return { count: Number(result[0]), ttlMs: Math.max(0, Number(result[1])) };
    }

    const now = Date.now();
    for (const [entryKey, entry] of this.localCounters) {
      if (entry.resetAt <= now) this.localCounters.delete(entryKey);
    }
    if (this.localCounters.size >= 10_000 && !this.localCounters.has(key)) {
      const oldestKey = this.localCounters.keys().next().value;
      if (oldestKey) this.localCounters.delete(oldestKey);
    }
    const current = this.localCounters.get(key);
    if (!current || current.resetAt <= now) {
      const next = { count: 1, resetAt: now + rule.ttlMs };
      this.localCounters.set(key, next);
      return { count: 1, ttlMs: rule.ttlMs };
    }
    current.count += 1;
    return { count: current.count, ttlMs: Math.max(0, current.resetAt - now) };
  }

  async canActivate(context: any): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const path = String(request.path || request.url?.split('?')[0] || '');
    if (!path.startsWith('/api/auth/')) return true;

    const ip = String(request.ip || request.socket?.remoteAddress || 'unknown');
    const ipHash = createHash('sha256').update(ip).digest('hex').slice(0, 32);

    try {
      for (const rule of this.getRules(path)) {
        const key = `zukkolab:rate-limit:v1:${rule.bucket}:${ipHash}`;
        const result = await this.consume(key, rule);
        if (result.count > rule.limit) {
          const retryAfter = Math.max(1, Math.ceil(result.ttlMs / 1000));
          throw new HttpException(
            { statusCode: HttpStatus.TOO_MANY_REQUESTS, message: 'Juda ko‘p so‘rov yuborildi. Birozdan keyin qayta urinib ko‘ring.', retryAfter },
            HttpStatus.TOO_MANY_REQUESTS,
            { cause: undefined },
          );
        }
      }
      return true;
    } catch (error) {
      if (error instanceof HttpException) throw error;
      if (this.redis) {
        this.logger.error('Rate limit tekshiruvi bajarilmadi; auth endpoint xavfsizlik uchun vaqtincha yopildi.');
        throw new ServiceUnavailableException('Kirish xizmati vaqtincha band. Keyinroq urinib ko‘ring.');
      }
      throw error;
    }
  }
}
