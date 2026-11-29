import { afterEach, describe, expect, it, jest } from '@jest/globals';
import { UnauthorizedException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { InternalReleaseNotificationsController } from './internal-release-notifications.controller';
import type { NotificationsService } from './notifications.service';
import type { TelegramChannelService } from '../telegram-channel/telegram-channel.service';

describe('InternalReleaseNotificationsController', () => {
  afterEach(() => jest.restoreAllMocks());

  it('rejects requests without the configured release secret', async () => {
    const broadcastContent = jest.fn();
    const publishAnnouncementOnce = jest.fn();
    const notifications = { broadcastContent } as unknown as NotificationsService;
    const telegram = { publishAnnouncementOnce } as unknown as TelegramChannelService;
    const config = { get: jest.fn().mockReturnValue('expected-secret') } as unknown as ConfigService;
    const controller = new InternalReleaseNotificationsController(config, notifications, telegram);

    await expect(controller.publishRelease('wrong-secret', {
      eventId: 'abcdef1234567', title: 'Update', body: 'Details',
    })).rejects.toBeInstanceOf(UnauthorizedException);
    expect(broadcastContent).not.toHaveBeenCalled();
    expect(publishAnnouncementOnce).not.toHaveBeenCalled();
  });

  it('notifies all users and the Telegram channel once for a valid release event', async () => {
    const pushResult = { recipients: 12, devices: 9, duplicate: false };
    const broadcastContent = jest.fn().mockResolvedValue(pushResult);
    const publishAnnouncementOnce = jest.fn().mockResolvedValue(true);
    const notifications = { broadcastContent } as unknown as NotificationsService;
    const telegram = { publishAnnouncementOnce } as unknown as TelegramChannelService;
    const config = { get: jest.fn().mockReturnValue('expected-secret') } as unknown as ConfigService;
    const controller = new InternalReleaseNotificationsController(config, notifications, telegram);

    await expect(controller.publishRelease('expected-secret', {
      eventId: 'abcdef1234567890', title: 'ZELQEN CORE yangilandi', body: 'Yangi versiya tayyor.',
    })).resolves.toEqual({ sent: true, ...pushResult, telegramPublished: true });
    expect(broadcastContent).toHaveBeenCalledWith(
      { title: 'ZELQEN CORE yangilandi', body: 'Yangi versiya tayyor.', data: { screen: 'notifications', eventId: 'abcdef1234567890' } },
      'release:abcdef1234567890',
    );
    expect(publishAnnouncementOnce).toHaveBeenCalledWith(
      'abcdef1234567890', 'ZELQEN CORE yangilandi', 'Yangi versiya tayyor.',
    );
  });

  it('does not publish malformed release payloads', async () => {
    const broadcastContent = jest.fn();
    const publishAnnouncementOnce = jest.fn();
    const notifications = { broadcastContent } as unknown as NotificationsService;
    const telegram = { publishAnnouncementOnce } as unknown as TelegramChannelService;
    const config = { get: jest.fn().mockReturnValue('expected-secret') } as unknown as ConfigService;
    const controller = new InternalReleaseNotificationsController(config, notifications, telegram);

    await expect(controller.publishRelease('expected-secret', {
      eventId: 'not-a-commit', title: '', body: '',
    })).resolves.toEqual({ sent: false, reason: 'invalid_payload' });
    expect(broadcastContent).not.toHaveBeenCalled();
    expect(publishAnnouncementOnce).not.toHaveBeenCalled();
  });
});
