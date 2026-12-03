import { afterEach, describe, expect, it, jest } from '@jest/globals';
import type { ConfigService } from '@nestjs/config';
import { TelegramChannelService, getMotivationalMessage, getScheduledRecommendation, getTashkentThreeHourSlot } from './telegram-channel.service';

describe('TelegramChannelService', () => {
  const originalFetch = global.fetch;
  let service: TelegramChannelService;

  afterEach(async () => {
    if (service) await service.onModuleDestroy();
    global.fetch = originalFetch;
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  it('uses three-hour slots aligned to Tashkent local time', () => {
    const beforeThree = Date.parse('2026-11-28T21:59:00.000Z'); // 02:59 in Tashkent
    const atThree = Date.parse('2026-11-28T22:00:00.000Z'); // 03:00 in Tashkent
    expect(getTashkentThreeHourSlot(atThree)).toBe(getTashkentThreeHourSlot(beforeThree) + 1);
  });

  it('rotates natural motivational copy and pairs every post with a different app feature', () => {
    expect(getMotivationalMessage(0)).not.toBe(getMotivationalMessage(1));
    expect(getMotivationalMessage(0)).toContain('Katta natijalar');
    const first = getScheduledRecommendation(0);
    const second = getScheduledRecommendation(1);
    expect(first.feature).toContain('AI Ustoz');
    expect(second.feature).toContain('dars');
    expect(first.action).not.toBe(second.action);
    expect([first.message, first.feature, first.action].join(' ')).not.toMatch(/motivatsiya/i);
  });

  it('publishes admin announcements with escaped HTML and the app link', async () => {
    const values: Record<string, string> = {
      TELEGRAM_CHANNEL_BOT_TOKEN: 'test-token',
      TELEGRAM_CHANNEL_ID: '@zelqencore',
      ZELQEN_APP_URL: 'https://example.test/app/',
    };
    service = new TelegramChannelService({ get: (key: string) => values[key] } as unknown as ConfigService);
    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ ok: true }),
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    await expect(service.publishAnnouncement('Yangilik <1>', 'Yangi & foydali')).resolves.toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.telegram.org/bottest-token/sendMessage');
    const payload = JSON.parse(init.body as string) as { chat_id: string; text: string; parse_mode: string; reply_markup: { inline_keyboard: Array<Array<{ url: string; text?: string }>> } };
    expect(payload.chat_id).toBe('@zelqencore');
    expect(payload.parse_mode).toBe('HTML');
    expect(payload.text).toContain('Yangilik &lt;1&gt;');
    expect(payload.text).toContain('Yangi &amp; foydali');
    expect(payload.reply_markup.inline_keyboard[0][0].url).toBe('https://example.test/app/');
    expect(payload.reply_markup.inline_keyboard[1][0].url).toBe('https://t.me/Zelqencorerefbot');
    expect(payload.reply_markup.inline_keyboard[1][0].text).toContain('Do‘st taklif qilish');
  });


  it('uses the current ZukkoLab app URL when no URL override is configured', async () => {
    const values: Record<string, string> = {
      TELEGRAM_CHANNEL_BOT_TOKEN: 'test-token',
      TELEGRAM_CHANNEL_ID: '@zelqencore',
    };
    service = new TelegramChannelService({ get: (key: string) => values[key] } as unknown as ConfigService);
    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ ok: true }),
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    await expect(service.publishAnnouncement('Test', 'Body')).resolves.toBe(true);
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const payload = JSON.parse(init.body as string) as { text: string; reply_markup: { inline_keyboard: Array<Array<{ url: string }>> } };
    expect(payload.text).toContain('https://zukkolab.up.railway.app/app/');
    expect(payload.reply_markup.inline_keyboard[0][0].url).toBe('https://zukkolab.up.railway.app/app/');
  });

  it('waits three full hours after each successful channel post', async () => {
    jest.useFakeTimers();
    const startedAt = Date.parse('2026-11-29T08:00:00.000Z');
    jest.setSystemTime(startedAt);
    const values = new Map<string, { value: string; expiresAt: number }>();
    const fakeRedis = {
      status: 'ready',
      on: () => undefined,
      set: async (key: string, value: string, _mode: string, ttl: number, nx?: string) => {
        const current = values.get(key);
        if (nx === 'NX' && current && current.expiresAt > Date.now()) return null;
        values.set(key, { value, expiresAt: Date.now() + ttl * 1000 });
        return 'OK';
      },
      get: async (key: string) => values.get(key)?.value,
      ttl: async (key: string) => {
        const current = values.get(key);
        return current && current.expiresAt > Date.now()
          ? Math.floor((current.expiresAt - Date.now()) / 1000)
          : -2;
      },
      eval: async (_script: string, _keys: number, key: string, token: string) => {
        if (values.get(key)?.value === token) values.delete(key);
        return 1;
      },
      quit: async () => 'OK',
      disconnect: () => undefined,
    };
    const config = {
      TELEGRAM_CHANNEL_BOT_TOKEN: 'test-token',
      VALKEY_HOST: '127.0.0.1',
    };
    service = new TelegramChannelService({ get: (key: string) => config[key as keyof typeof config] } as unknown as ConfigService);
    Object.defineProperty(service, 'redis', { value: fakeRedis });
    (service as unknown as { enabled: boolean }).enabled = true;
    const send = jest.fn().mockResolvedValue(true);
    (service as unknown as { sendMessage: (message: string) => Promise<boolean> }).sendMessage = send;
    const publish = (service as unknown as { publishScheduledMotivation: () => Promise<void> }).publishScheduledMotivation;

    await publish.call(service);
    expect(send).toHaveBeenCalledTimes(1);
    const firstPost = (send.mock.calls[0] as [string])[0];
    expect(firstPost).toContain('ZukkoLab');
    const expectedRecommendation = getScheduledRecommendation(getTashkentThreeHourSlot(startedAt));
    expect(firstPost).toContain(expectedRecommendation.feature);
    expect(firstPost).toContain(expectedRecommendation.action);
    expect(firstPost).toContain('https://t.me/Zelqencorerefbot');
    expect(firstPost).not.toContain('ZelqenCoreBot');
    expect(firstPost).not.toMatch(/motivatsiya/i);
    expect(firstPost).toContain('\n');
    expect(firstPost).not.toContain('\\n');

    jest.setSystemTime(startedAt + 2 * 60 * 60 * 1000 + 59 * 60 * 1000);
    await publish.call(service);
    expect(send).toHaveBeenCalledTimes(1);

    jest.setSystemTime(startedAt + 3 * 60 * 60 * 1000);
    await publish.call(service);
    expect(send).toHaveBeenCalledTimes(2);
  });

  it('does not attempt a Telegram request when the channel token is absent', async () => {
    service = new TelegramChannelService({ get: () => undefined } as unknown as ConfigService);
    const fetchMock = jest.fn();
    global.fetch = fetchMock as unknown as typeof fetch;
    await expect(service.publishAnnouncement('Test', 'Body')).resolves.toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
