import { describe, expect, it, jest } from '@jest/globals';
import type { Repository } from 'typeorm';
import { NotificationsService } from './notifications.service';
import { UserNotification } from './entities/user-notification.entity';
import { PushDevice } from './entities/push-device.entity';
import { UserFollow } from './entities/user-follow.entity';
import { User } from './entities/user.entity';

describe('NotificationsService inbox metadata', () => {
  it('persists DM deep-link metadata with the in-app notification', async () => {
    let inserted: Record<string, unknown> | undefined;
    const builder = {
      insert: () => builder, into: () => builder,
      values: (value: Record<string, unknown>) => { inserted = value; return builder; },
      orIgnore: () => builder, returning: () => builder,
      execute: async () => ({ raw: [{ id: 'notification-1' }] }),
    };
    const notifications = { createQueryBuilder: jest.fn(() => builder) };
    const devices = { find: jest.fn().mockResolvedValue([]) };
    const service = new NotificationsService(
      notifications as unknown as Repository<UserNotification>,
      devices as unknown as Repository<PushDevice>,
      {} as Repository<UserFollow>,
      {} as Repository<User>,
    );

    await expect(service.sendToUser('recipient-1', 'directMessages', {
      title: 'Sender', body: 'Salom', data: { screen: 'chat', senderId: 'sender-1', conversationId: 'conversation-1' },
    }, 'dm:message-1')).resolves.toEqual({ sent: true, duplicate: false });
    expect(inserted?.eventId).toBe('dm:message-1');
    expect(typeof inserted?.data).toBe('function');
    expect((inserted?.data as () => string)()).toBe(JSON.stringify({ screen: 'chat', senderId: 'sender-1', conversationId: 'conversation-1' }));
  });
});
