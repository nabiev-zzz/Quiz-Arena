import { ConflictException, ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { AccountDeletionService } from './account-deletion.service';

describe('AccountDeletionService', () => {
  const user = {
    id: 'user-1',
    status: 'active',
    role: 'user',
    email: 'person@example.com',
    emailVerifiedAt: new Date(),
    zcBalance: 0,
    phoneNumber: null,
    phoneVerifiedAt: null,
    telegramSubject: null,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
  } as any;

  let service: AccountDeletionService;
  let users: any;
  let dataSource: any;
  let manager: any;
  let emailAuth: any;
  let otp: any;
  let storage: any;
  let telegramBot: any;
  let telegramSessions: any;
  let telegramSessionQuery: any;

  beforeEach(() => {
    users = { findOne: jest.fn().mockResolvedValue({ ...user }) };
    manager = {
      query: jest.fn(async (sql: string) => {
        if (sql.includes('SELECT id, status, role, "zcBalance" FROM users')) {
          return [{ id: 'user-1', status: 'active', role: 'user', zcBalance: 0 }];
        }
        if (sql.includes('COUNT(*)::int AS count')) return [{ count: 0 }];
        if (sql.includes('SELECT "mediaKey" AS key')) return [{ key: 'community/user-1/123e4567-e89b-12d3-a456-426614174000.jpg' }];
        return [];
      }),
    };
    dataSource = {
      query: jest.fn().mockResolvedValue([]),
      transaction: jest.fn(async (callback: (manager: unknown) => Promise<unknown>) => callback(manager)),
    };
    emailAuth = {
      issueAccountDeletionCode: jest.fn().mockResolvedValue(undefined),
      verifyAccountDeletionCode: jest.fn().mockResolvedValue('person@example.com'),
      issueTelegramAccountDeletionCode: jest.fn().mockResolvedValue(undefined),
      verifyTelegramAccountDeletionCode: jest.fn().mockResolvedValue(undefined),
    };
    otp = { issue: jest.fn().mockResolvedValue(undefined), verify: jest.fn().mockResolvedValue('998901234567') };
    storage = { delete: jest.fn().mockResolvedValue({ deleted: true }), deleteUserMediaPrefix: jest.fn().mockResolvedValue(undefined) };
    telegramBot = { isConfigured: jest.fn().mockReturnValue(false), sendAccountDeletionCode: jest.fn().mockResolvedValue(undefined), getStartUrl: jest.fn((payload: string) => `https://t.me/zukkolab_bot?start=${payload}`) };
    telegramSessionQuery = {
      update: jest.fn().mockReturnThis(), set: jest.fn().mockReturnThis(), where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(), orderBy: jest.fn().mockReturnThis(),
      execute: jest.fn().mockResolvedValue({ affected: 1 }), getOne: jest.fn().mockResolvedValue(null),
      getCount: jest.fn().mockResolvedValue(0),
    };
    telegramSessions = {
      create: jest.fn((input: unknown) => input), save: jest.fn(async (input: unknown) => input),
      createQueryBuilder: jest.fn(() => telegramSessionQuery),
    };
    service = new AccountDeletionService(users, dataSource, telegramSessions, emailAuth, otp, storage, telegramBot);
  });

  it('sends the code only to the account email that is already verified', async () => {
    await expect(service.requestCode('user-1')).resolves.toMatchObject({
      channel: 'email',
      destination: 'p***@example.com',
      expiresInSeconds: 600,
    });
    expect(emailAuth.issueAccountDeletionCode).toHaveBeenCalledWith('person@example.com');
    expect(otp.issue).not.toHaveBeenCalled();
  });

  it('sends the account deletion code to the linked Telegram bot before email or SMS', async () => {
    users.findOne.mockResolvedValue({ ...user, telegramSubject: '123456789' });
    emailAuth.issueTelegramAccountDeletionCode.mockImplementation(async (_id: string, deliver: (code: string) => Promise<void>) => deliver('123456'));
    await expect(service.requestCode('user-1')).resolves.toMatchObject({
      channel: 'telegram',
      destination: 'Telegram bot',
      expiresInSeconds: 300,
      botUrl: 'https://t.me/zukkolab_bot?start=delete_account',
    });
    expect(emailAuth.issueTelegramAccountDeletionCode).toHaveBeenCalledWith('123456789', expect.any(Function));
    expect(telegramBot.sendAccountDeletionCode).toHaveBeenCalledWith(123456789, '123456');
    expect(emailAuth.issueAccountDeletionCode).not.toHaveBeenCalled();
    expect(otp.issue).not.toHaveBeenCalled();
  });

  it('asks the user to start the Telegram bot before retrying when the bot chat is not open', async () => {
    users.findOne.mockResolvedValue({ ...user, telegramSubject: '123456789' });
    emailAuth.issueTelegramAccountDeletionCode.mockImplementation(async (_id: string, deliver: (code: string) => Promise<void>) => deliver('123456'));
    telegramBot.sendAccountDeletionCode.mockRejectedValue(new ForbiddenException('Botni avval oching'));
    await expect(service.requestCode('user-1')).resolves.toMatchObject({
      channel: 'telegram',
      requiresBotStart: true,
      botUrl: 'https://t.me/zukkolab_bot?start=delete_account',
    });
  });

  it('creates a one-time Telegram deep link for accounts without a linked Telegram identity', async () => {
    telegramBot.isConfigured.mockReturnValue(true);
    const result = await service.requestCode('user-1');
    expect(result).toMatchObject({
      channel: 'telegram',
      destination: 'Telegram bot',
      requiresBotStart: true,
      expiresInSeconds: 600,
    });
    expect((result as { botUrl?: string }).botUrl).toMatch(/^https:\/\/t\.me\/zukkolab_bot\?start=delete_[A-Za-z0-9_-]{30,40}$/);
    expect(telegramSessions.save).toHaveBeenCalledWith(expect.objectContaining({
      purpose: 'account_deletion',
      userId: 'user-1',
      telegramUserId: null,
      consumedAt: null,
    }));
    expect(emailAuth.issueAccountDeletionCode).not.toHaveBeenCalled();
  });

  it('verifies the unlinked Telegram session code before deleting the account', async () => {
    const session = {
      telegramUserId: '987654321',
      consumedAt: null,
    };
    telegramSessionQuery.getCount.mockResolvedValue(1);
    telegramSessionQuery.getOne.mockResolvedValue(session);
    const result = await service.confirmAndDelete('user-1', '123456');
    expect(result.deleted).toBe(true);
    expect(emailAuth.verifyTelegramAccountDeletionCode).toHaveBeenCalledWith('987654321', '123456');
    expect(session.consumedAt).toBeInstanceOf(Date);
    expect(telegramSessions.save).toHaveBeenCalledWith(session);
  });

  it('supports the external web request without revealing whether an account exists', async () => {
    const response = await service.requestCodeForContact('PERSON@example.com');
    expect(response.accepted).toBe(true);
    expect(emailAuth.issueAccountDeletionCode).toHaveBeenCalledWith('person@example.com');

    users.findOne.mockResolvedValue(null);
    const missing = await service.requestCodeForContact('missing@example.com');
    expect(missing).toEqual(response);
  });

  it('sends and verifies a web deletion code through the exact verified phone supplied', async () => {
    const phoneUser = { ...user, emailVerifiedAt: new Date(), phoneNumber: '998901234567', phoneVerifiedAt: new Date() };
    users.findOne.mockResolvedValue(phoneUser);
    await service.requestCodeForContact('90 123 45 67');
    expect(otp.issue).toHaveBeenCalledWith('998901234567', 'account_deletion');

    const result = await service.confirmAndDeleteForContact('90 123 45 67', '123456');
    expect(result.deleted).toBe(true);
    expect(otp.verify).toHaveBeenCalledWith('998901234567', 'account_deletion', '123456');
    expect(emailAuth.verifyAccountDeletionCode).not.toHaveBeenCalled();
  });

  it('refuses deletion when the account has no verified email or phone', async () => {
    users.findOne.mockResolvedValue({ ...user, emailVerifiedAt: null, phoneNumber: null, phoneVerifiedAt: null });
    await expect(service.requestCode('user-1')).rejects.toBeInstanceOf(ForbiddenException);
    expect(emailAuth.issueAccountDeletionCode).not.toHaveBeenCalled();
  });

  it('verifies the one-time code, clears personal content, and pseudonymizes retained audit records', async () => {
    const result = await service.confirmAndDelete('user-1', '123456');

    expect(result.deleted).toBe(true);
    expect(emailAuth.verifyAccountDeletionCode).toHaveBeenCalledWith('person@example.com', '123456');
    expect(dataSource.transaction).toHaveBeenCalledTimes(1);
    const sql = manager.query.mock.calls.map((call: unknown[]) => String(call[0])).join('\n');
    expect(sql).toContain('DELETE FROM community_posts');
    expect(sql).toContain('DELETE FROM direct_messages');
    expect(sql).toContain('DELETE FROM ai_tutor_messages');
    expect(sql).toContain('UPDATE subscription_payments SET "providerPayload" = NULL');
    expect(sql).toContain("'user', 'deleted'");
    expect(sql).toContain('UPDATE zc_transactions SET "userId" = $2');
    expect(sql).toContain('UPDATE zc_store_items SET "userId" = $2');
    expect(sql).toContain('UPDATE user_subscriptions SET');
    expect(sql).toContain('DELETE FROM auth_refresh_tokens WHERE "userId" = $1');
    expect(sql).toContain('DELETE FROM auth_email_codes WHERE email = $1 OR email = $2');
    expect(sql).toContain('DELETE FROM users WHERE id = $1');
    expect(sql).toContain('account_deletion_media_cleanup');
  });

  it('verifies Telegram deletion codes for accounts linked to Telegram', async () => {
    users.findOne.mockResolvedValue({ ...user, telegramSubject: '123456789' });
    const result = await service.confirmAndDelete('user-1', '123456');
    expect(result.deleted).toBe(true);
    expect(emailAuth.verifyTelegramAccountDeletionCode).toHaveBeenCalledWith('123456789', '123456');
    expect(emailAuth.verifyAccountDeletionCode).not.toHaveBeenCalled();
  });

  it('blocks code issuance while an external auto-renewing subscription is active', async () => {
    dataSource.query.mockImplementation(async (sql: string) =>
      sql.includes('user_subscriptions') ? [{ count: 1 }] : [{ count: 0 }],
    );
    await expect(service.requestCode('user-1')).rejects.toBeInstanceOf(ConflictException);
    expect(emailAuth.issueAccountDeletionCode).not.toHaveBeenCalled();
    expect(otp.issue).not.toHaveBeenCalled();
  });

  it('rejects an already deleted account before sending a code', async () => {
    users.findOne.mockResolvedValue({ ...user, status: 'deleted' });
    await expect(service.requestCode('user-1')).rejects.toBeInstanceOf(UnauthorizedException);
    expect(emailAuth.issueAccountDeletionCode).not.toHaveBeenCalled();
  });
});
