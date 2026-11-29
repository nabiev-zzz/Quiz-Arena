import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { UserNotification } from './entities/user-notification.entity';
import { PushDevice } from './entities/push-device.entity';
import { UserFollow } from './entities/user-follow.entity';
import { User } from './entities/user.entity';

type PushCategory = 'directMessages' | 'tasks' | 'content' | 'battle' | 'profile' | 'social' | 'wallet' | 'learning' | 'subscription' | 'system';
type PushPayload = { title: string; body: string; data?: Record<string, unknown> };

function tashkentDate(): string {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tashkent', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

@Injectable()
export class NotificationsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(NotificationsService.name);
  private scheduler: ReturnType<typeof setInterval> | undefined;
  private schedulerBusy = false;

  constructor(
    @InjectRepository(UserNotification) private readonly notifications: Repository<UserNotification>,
    @InjectRepository(PushDevice) private readonly devices: Repository<PushDevice>,
    @InjectRepository(UserFollow) private readonly follows: Repository<UserFollow>,
    @InjectRepository(User) private readonly users: Repository<User>,
  ) {}

  onModuleInit() {
    // The database atomically claims due reminders, so multiple API replicas do not send duplicates.
    this.scheduler = setInterval(() => void this.runScheduledNotifications(), 60_000);
    this.scheduler.unref?.();
  }

  onModuleDestroy() { if (this.scheduler) clearInterval(this.scheduler); }

  private async runScheduledNotifications() {
    if (this.schedulerBusy) return;
    this.schedulerBusy = true;
    try {
      const date = tashkentDate();
      const daily = await this.devices.createQueryBuilder().update(PushDevice)
        .set({ lastDailyTaskDate: date })
        .where('enabled = true AND "tasksEnabled" = true AND "lastDailyTaskDate" IS DISTINCT FROM :date', { date })
        .returning(['userId']).execute();
      const dailyUsers = [...new Set((daily.raw as Array<{ userId: string }>).map((row) => row.userId))];
      for (const userId of dailyUsers) {
        await this.sendToUser(userId, 'tasks', { title: 'Yangi kunlik vazifalar 🎯', body: 'Bugungi vazifalaringiz yangilandi. Mukofotlarni qo‘lga kiriting!', data: { screen: 'daily-tasks' } });
      }

      const due = await this.devices.createQueryBuilder().update(PushDevice)
        .set({ lastBattleReminderAt: () => 'now()' })
        .where('enabled = true AND "battleEnabled" = true AND "lastBattleReminderAt" <= now() - interval \'4 hours\'')
        .returning(['userId']).execute();
      const battleUsers = [...new Set((due.raw as Array<{ userId: string }>).map((row) => row.userId))];
      for (const userId of battleUsers) {
        await this.sendToUser(userId, 'battle', { title: 'Battle vaqti! ⚡', body: 'Bilimingizni sinab ko‘ring — raqiblar maydonda kutmoqda. Bitta jang sizni yangi marraga yaqinlashtiradi!', data: { screen: 'battle' } });
      }
    } catch (error) {
      this.logger.warn(`Rejalashtirilgan bildirishnoma yuborilmadi: ${error instanceof Error ? error.message : 'noma’lum xato'}`);
    } finally { this.schedulerBusy = false; }
  }

  async registerDevice(userId: string, token: string) {
    const expoPushToken = typeof token === 'string' ? token.trim() : '';
    if (!/^ExpoPushToken\[[A-Za-z0-9_-]+\]$/.test(expoPushToken) && !/^ExponentPushToken\[[A-Za-z0-9_-]+\]$/.test(expoPushToken)) {
      throw new Error('Expo push token noto‘g‘ri');
    }
    let device = await this.devices.findOne({ where: { expoPushToken } });
    if (device) {
      device.userId = userId;
      device.enabled = true;
    } else {
      device = this.devices.create({ userId, expoPushToken, lastDailyTaskDate: tashkentDate() });
    }
    return this.devices.save(device);
  }

  async updateDevicePreferences(userId: string, input: Partial<Record<'enabled' | 'directMessagesEnabled' | 'tasksEnabled' | 'contentEnabled' | 'battleEnabled', boolean>>) {
    const devices = await this.devices.find({ where: { userId } });
    for (const device of devices) Object.assign(device, input);
    if (devices.length) await this.devices.save(devices);
    return { updated: devices.length };
  }

  async removeDevice(userId: string, token: string) {
    await this.devices.delete({ userId, expoPushToken: token });
    return { removed: true };
  }

  private preferenceField(category: PushCategory): 'directMessagesEnabled' | 'tasksEnabled' | 'contentEnabled' | 'battleEnabled' {
    return category === 'directMessages' ? 'directMessagesEnabled' : category === 'tasks' ? 'tasksEnabled' : category === 'battle' ? 'battleEnabled' : 'contentEnabled';
  }

  async sendPushToUser(userId: string, category: PushCategory, payload: PushPayload) {
    const preference = this.preferenceField(category);
    const devices = await this.devices.find({ where: { userId, enabled: true, [preference]: true } });
    if (devices.length) await this.sendToDevices(devices, payload);
    return { devices: devices.length };
  }

  async sendToUser(userId: string, category: PushCategory, payload: PushPayload, eventId?: string) {
    if (eventId) {
      const inserted = await this.notifications.createQueryBuilder().insert().into(UserNotification)
        .values({ userId, type: category, title: payload.title, body: payload.body, data: payload.data ? () => JSON.stringify(payload.data) : null, eventId, isRead: false })
        .orIgnore().returning(['id']).execute();
      if (!(inserted.raw as Array<{ id: string }>).length) return { sent: false, duplicate: true };
    } else {
      await this.notifications.save(this.notifications.create({ userId, type: category, title: payload.title, body: payload.body, data: payload.data ?? null }));
    }
    await this.sendPushToUser(userId, category, payload);
    return { sent: true, duplicate: false };
  }

  async notifyFollowers(authorId: string, payload: PushPayload) {
    const rows = await this.follows.find({ where: { followedId: authorId } });
    const userIds = [...new Set(rows.map((row) => row.followerId))];
    await this.sendToUsers(userIds, 'content', payload);
  }

  async broadcastContent(payload: PushPayload, eventId?: string) {
    // In-app notifications reach every active account, including users who have
    // not granted OS push permission or have not registered a device yet.
    const users = await this.users.find({ where: { status: 'active' }, select: { id: true } });
    const values = users.map((user) => ({
      userId: user.id,
      type: 'content',
      title: payload.title,
      body: payload.body,
      data: payload.data ? () => JSON.stringify(payload.data) : null,
      eventId: eventId ?? null,
      isRead: false,
    }));
    let createdUserIds = users.map((user) => user.id);
    if (values.length) {
      const query = this.notifications.createQueryBuilder().insert().into(UserNotification).values(values).returning(['userId']);
      const inserted = eventId ? await query.orIgnore().execute() : await query.execute();
      createdUserIds = [...new Set((inserted.raw as Array<{ userId: string }>).map((row) => row.userId))];
    }
    const devices = createdUserIds.length
      ? await this.devices.find({ where: { userId: In(createdUserIds), enabled: true, contentEnabled: true } })
      : [];
    if (devices.length) await this.sendToDevices(devices, payload);
    return { recipients: createdUserIds.length, devices: devices.length, duplicate: Boolean(eventId && createdUserIds.length === 0) };
  }

  private async sendToUsers(userIds: string[], category: PushCategory, payload: PushPayload) {
    if (!userIds.length) return;
    const preference = category === 'directMessages' ? 'directMessagesEnabled' : category === 'tasks' ? 'tasksEnabled' : category === 'content' ? 'contentEnabled' : 'battleEnabled';
    const devices = await this.devices.find({ where: { userId: In(userIds), enabled: true, [preference]: true } });
    await this.notifications.insert(userIds.map((userId) => ({ userId, type: category, title: payload.title, body: payload.body, data: payload.data ? () => JSON.stringify(payload.data) : null, isRead: false })));
    await this.sendToDevices(devices, payload);
  }

  private async sendToDevices(devices: PushDevice[], payload: PushPayload) {
    if (!devices.length) return;
    for (let index = 0; index < devices.length; index += 100) {
      const batch = devices.slice(index, index + 100);
      try {
        const response = await fetch('https://exp.host/--/api/v2/push/send', {
          method: 'POST', headers: { Accept: 'application/json', 'Accept-encoding': 'gzip, deflate', 'Content-Type': 'application/json' },
          body: JSON.stringify(batch.map((device) => ({ to: device.expoPushToken, sound: 'default', priority: 'high', channelId: 'default', title: payload.title, body: payload.body, data: payload.data ?? {} }))),
        });
        if (!response.ok) throw new Error(`Expo Push HTTP ${response.status}`);
        const result = await response.json() as { data?: Array<{ status?: string; details?: { error?: string } }> };
        const invalid = batch.filter((_device, i) => result.data?.[i]?.details?.error === 'DeviceNotRegistered').map((device) => device.id);
        if (invalid.length) await this.devices.delete({ id: In(invalid) });
      } catch (error) {
        this.logger.warn(`Push yuborishda xatolik: ${error instanceof Error ? error.message : 'noma’lum xato'}`);
      }
    }
  }

  async list(userId: string) {
    const [items, unread] = await Promise.all([
      this.notifications.find({ where: { userId }, order: { createdAt: 'DESC' }, take: 50 }),
      this.notifications.count({ where: { userId, isRead: false } }),
    ]);
    return { items, unread };
  }
  async markRead(userId: string, id: string) {
    await this.notifications.update({ id, userId }, { isRead: true });
    return this.list(userId);
  }
  async markAllRead(userId: string) {
    await this.notifications.update({ userId, isRead: false }, { isRead: true });
    return this.list(userId);
  }
}
