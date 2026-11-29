import { Body, Controller, Headers, Post, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { timingSafeEqual } from 'node:crypto';
import { NotificationsService } from './notifications.service';
import { TelegramChannelService } from '../telegram-channel/telegram-channel.service';

interface ReleaseNotificationBody {
  eventId?: string;
  title?: string;
  body?: string;
}

@Controller('api/internal/notifications')
export class InternalReleaseNotificationsController {
  constructor(
    private readonly config: ConfigService,
    private readonly notifications: NotificationsService,
    private readonly telegramChannel: TelegramChannelService,
  ) {}

  @Post('release')
  async publishRelease(
    @Headers('x-release-token') token: string | undefined,
    @Body() input: ReleaseNotificationBody,
  ) {
    const expected = this.config.get<string>('ZELQEN_RELEASE_WEBHOOK_SECRET')?.trim() ?? '';
    const supplied = typeof token === 'string' ? token.trim() : '';
    const valid = expected.length > 0
      && supplied.length === expected.length
      && timingSafeEqual(Buffer.from(supplied), Buffer.from(expected));
    if (!valid) throw new UnauthorizedException();

    const eventId = typeof input?.eventId === 'string' ? input.eventId.trim().slice(0, 120) : '';
    const title = typeof input?.title === 'string' ? input.title.trim().slice(0, 120) : '';
    const body = typeof input?.body === 'string' ? input.body.trim().slice(0, 3500) : '';
    if (!/^[a-f0-9]{7,64}$/i.test(eventId) || !title || !body) {
      return { sent: false, reason: 'invalid_payload' };
    }

    const push = await this.notifications.broadcastContent(
      { title, body, data: { screen: 'notifications', eventId } },
      `release:${eventId}`,
    );
    const telegramPublished = await this.telegramChannel.publishAnnouncementOnce(eventId, title, body);
    return { sent: true, ...push, telegramPublished };
  }
}
