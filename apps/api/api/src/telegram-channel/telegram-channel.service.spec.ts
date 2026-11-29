import { afterEach, describe, expect, it, jest } from '@jest/globals';
import type { ConfigService } from '@nestjs/config';
import { TelegramChannelService, getMotivationalMessage, getTashkentThreeHourSlot } from './telegram-channel.service';

describe('TelegramChannelService', () => {
  const originalFetch = global.fetch;
  let service: TelegramChannelService;

  afterEach(async () => {
    if (service) await service.onModuleDestroy();
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  it('uses three-hour slots aligned to Tashkent local time', () => {
    const beforeThree = Date.parse('2026-11-28T21:59:00.000Z'); // 02:59 in Tashkent
    const atThree = Date.parse('2026-11-28T22:00:00.000Z'); // 03:00 in Tashkent
    expect(getTashkentThreeHourSlot(atThree)).toBe(getTashkentThreeHourSlot(beforeThree) + 1);
  });

  it('rotates motivational copy rather than repeating adjacent posts', () => {
    expect(getMotivationalMessage(0)).not.toBe(getMotivationalMessage(1));
    expect(getMotivationalMessage(0)).toContain('Katta natijalar');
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
    const payload = JSON.parse(init.body as string) as { chat_id: string; text: string; parse_mode: string; reply_markup: { inline_keyboard: Array<Array<{ url: string }>> } };
    expect(payload.chat_id).toBe('@zelqencore');
    expect(payload.parse_mode).toBe('HTML');
    expect(payload.text).toContain('Yangilik &lt;1&gt;');
    expect(payload.text).toContain('Yangi &amp; foydali');
    expect(payload.reply_markup.inline_keyboard[0][0].url).toBe('https://example.test/app/');
  });

  it('does not attempt a Telegram request when the channel token is absent', async () => {
    service = new TelegramChannelService({ get: () => undefined } as unknown as ConfigService);
    const fetchMock = jest.fn();
    global.fetch = fetchMock as unknown as typeof fetch;
    await expect(service.publishAnnouncement('Test', 'Body')).resolves.toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
