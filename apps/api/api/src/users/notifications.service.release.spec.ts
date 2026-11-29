import { afterEach, describe, expect, it, jest } from '@jest/globals';
import type { Repository } from 'typeorm';
import { NotificationsService } from './notifications.service';
import { UserNotification } from './entities/user-notification.entity';
import { PushDevice } from './entities/push-device.entity';
import { UserFollow } from './entities/user-follow.entity';
import { User } from './entities/user.entity';

describe('NotificationsService release broadcasts', () => {
  afterEach(() => jest.restoreAllMocks());

  it('creates an in-app notification for every active user, not only push-enabled devices', async () => {
    const users = { find: jest.fn().mockResolvedValue([{ id: 'user-1' }, { id: 'user-2' }]) };
    const devices = { find: jest.fn().mockResolvedValue([{ id: 'device-1', userId: 'user-1' }]) };
    const insertedValues: Array<Record<string, unknown>> = [];
    const builder = {
      insert: () => builder,
      into: () => builder,
      values: (values: Array<Record<string, unknown>>) => { insertedValues.push(...values); return builder; },
      returning: () => builder,
      orIgnore: () => builder,
      execute: async () => ({ raw: [{ userId: 'user-1' }, { userId: 'user-2' }] }),
    };
    const notifications = { createQueryBuilder: jest.fn(() => builder) };
    const service = new NotificationsService(
      notifications as unknown as Repository<UserNotification>,
      devices as unknown as Repository<PushDevice>,
      {} as Repository<UserFollow>,
      users as unknown as Repository<User>,
    );
    const sendToDevices = jest.spyOn(service as unknown as { sendToDevices: (items: PushDevice[], payload: unknown) => Promise<void> }, 'sendToDevices').mockResolvedValue(undefined);

    await expect(service.broadcastContent({ title: 'Yangilanish', body: 'Yangi versiya' }, 'release:abcdef1234567'))
      .resolves.toEqual({ recipients: 2, devices: 1, duplicate: false });
    expect(users.find).toHaveBeenCalledWith({ where: { status: 'active' }, select: { id: true } });
    expect(insertedValues.map((item) => item.userId)).toEqual(['user-1', 'user-2']);
    expect(insertedValues.every((item) => item.eventId === 'release:abcdef1234567')).toBe(true);
    expect(devices.find).toHaveBeenCalledWith({
      where: { userId: expect.anything(), enabled: true, contentEnabled: true },
    });
    expect(sendToDevices).toHaveBeenCalledTimes(1);
  });

  it('does not resend push notifications when the release event was already recorded', async () => {
    const users = { find: jest.fn().mockResolvedValue([{ id: 'user-1' }]) };
    const devices = { find: jest.fn() };
    const builder = {
      insert: () => builder,
      into: () => builder,
      values: () => builder,
      returning: () => builder,
      orIgnore: () => builder,
      execute: async () => ({ raw: [] }),
    };
    const notifications = { createQueryBuilder: jest.fn(() => builder) };
    const service = new NotificationsService(
      notifications as unknown as Repository<UserNotification>,
      devices as unknown as Repository<PushDevice>,
      {} as Repository<UserFollow>,
      users as unknown as Repository<User>,
    );
    const sendToDevices = jest.spyOn(service as unknown as { sendToDevices: (items: PushDevice[], payload: unknown) => Promise<void> }, 'sendToDevices').mockResolvedValue(undefined);

    await expect(service.broadcastContent({ title: 'Yangilanish', body: 'Yangi versiya' }, 'release:abcdef1234567'))
      .resolves.toEqual({ recipients: 0, devices: 0, duplicate: true });
    expect(devices.find).not.toHaveBeenCalled();
    expect(sendToDevices).not.toHaveBeenCalled();
  });
});
