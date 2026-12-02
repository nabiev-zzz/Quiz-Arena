import {
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  Optional,
  OnModuleDestroy,
  OnModuleInit,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import * as bcrypt from 'bcryptjs';
import { DataSource, Repository } from 'typeorm';
import { User } from '../users/entities/user.entity';
import { CommunityStorageService } from '../users/community-storage.service';
import { AuthOtpService } from './auth-otp.service';
import { EmailAuthService } from './email-auth.service';
import { TelegramBotService } from './telegram-bot.service';
import { TelegramBotAuthSession } from './entities/telegram-bot-auth-session.entity';

type DeletionChannel = 'email' | 'phone' | 'telegram';
const GLOBAL_DELETED_USER_ID = '00000000-0000-4000-8000-000000000001';

@Injectable()
export class AccountDeletionService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(AccountDeletionService.name);
  private cleanupTimer: ReturnType<typeof setInterval> | undefined;
  private retentionTimer: ReturnType<typeof setInterval> | undefined;
  private cleanupBusy = false;
  private retentionBusy = false;

  constructor(
    @InjectRepository(User) private readonly users: Repository<User>,
    @InjectDataSource() private readonly dataSource: DataSource,
    @InjectRepository(TelegramBotAuthSession) private readonly telegramSessions: Repository<TelegramBotAuthSession>,
    private readonly emailAuth: EmailAuthService,
    private readonly otp: AuthOtpService,
    private readonly storage: CommunityStorageService,
    @Optional() private readonly telegramBot?: TelegramBotService,
  ) {}

  onModuleInit() {
    if (process.env.AI_WORKER_PROCESS === 'true') return;
    this.cleanupTimer = setInterval(() => void this.processPendingMediaCleanup(), 60_000);
    this.cleanupTimer.unref?.();
    this.retentionTimer = setInterval(() => void this.processExpiredRetention(), 6 * 60 * 60 * 1000);
    this.retentionTimer.unref?.();
    void this.processPendingMediaCleanup();
    void this.processExpiredRetention();
  }

  onModuleDestroy() {
    if (this.cleanupTimer) clearInterval(this.cleanupTimer);
    if (this.retentionTimer) clearInterval(this.retentionTimer);
  }

  private assertDeletableUser(user: User) {
    if (!user || user.status !== 'active') throw new UnauthorizedException('Faol akkaunt topilmadi');
    if (user.role !== 'user') throw new ForbiddenException('Administrator akkauntini ilova orqali o‘chirib bo‘lmaydi. Yordam xizmatiga murojaat qiling.');
  }

  private async assertBillingAllowsDeletion(userId: string) {
    const [renewals, payments] = await Promise.all([
      this.dataSource.query(
        `SELECT COUNT(*)::int AS count FROM user_subscriptions
         WHERE "userId" = $1 AND status = 'active' AND "autoRenew" = true
           AND ("expiresAt" IS NULL OR "expiresAt" > now())`,
        [userId],
      ) as Promise<Array<{ count: number }>>,
      this.dataSource.query(
        `SELECT COUNT(*)::int AS count FROM subscription_payments
         WHERE "userId" = $1 AND status = 'pending'`,
        [userId],
      ) as Promise<Array<{ count: number }>>,
    ]);
    if (Number(renewals[0]?.count ?? 0) > 0) {
      throw new ConflictException('Akkauntni o‘chirishdan oldin avtomatik yangilanadigan obunani Google Play yoki tegishli to‘lov xizmatida bekor qiling. Akkauntni o‘chirish tashqi obunani bekor qilmaydi.');
    }
    if (Number(payments[0]?.count ?? 0) > 0) {
      throw new ConflictException('Hisobingizda yakunlanmagan to‘lov bor. To‘lov yakunlangach yoki bekor qilingach qayta urinib ko‘ring.');
    }
  }

  private maskEmail(value: string) {
    const [name, domain] = value.split('@');
    return `${name.slice(0, 1)}***@${domain}`;
  }

  private maskPhone(value: string) {
    return `+*** *** ** ${value.slice(-4)}`;
  }

  private parseDeletionContact(identifier: string): { channel: DeletionChannel; value: string } {
    const trimmed = identifier.trim();
    if (trimmed.includes('@')) return { channel: 'email', value: trimmed.toLowerCase() };
    const digits = trimmed.replace(/\D/g, '');
    const phone = digits.startsWith('998') ? digits : digits.length === 9 ? '998' + digits : digits;
    return { channel: 'phone', value: phone };
  }

  private async findUserByDeletionContact(identifier: string) {
    const contact = this.parseDeletionContact(identifier);
    const user = contact.channel === 'email'
      ? await this.users.findOne({ where: { email: contact.value } })
      : await this.users.findOne({ where: { phoneNumber: contact.value } });
    return { contact, user };
  }

  async requestCodeForContact(identifier: string) {
    const { contact, user } = await this.findUserByDeletionContact(identifier);
    const generic = {
      accepted: true,
      message: 'Agar bu tasdiqlangan email yoki telefon raqamiga ulangan faol ZukkoLab akkaunti mavjud bo‘lsa, tasdiqlash kodi yuborildi. Kod kelmasa, yordam xizmatiga murojaat qiling.',
    };
    if (!user || user.status !== 'active' || user.role !== 'user') return generic;
    try {
      await this.assertBillingAllowsDeletion(user.id);
      if (contact.channel === 'email' && user.email === contact.value && user.emailVerifiedAt) {
        await this.emailAuth.issueAccountDeletionCode(user.email);
      } else if (contact.channel === 'phone' && user.phoneNumber === contact.value && user.phoneVerifiedAt) {
        await this.otp.issue(user.phoneNumber, 'account_deletion');
      } else {
        return generic;
      }
    } catch {
      // Keep the public response identical for missing, ineligible, rate-limited,
      // and delivery-failure cases to avoid account enumeration.
      this.logger.warn('External account deletion code request could not be completed.');
      return generic;
    }
    return generic;
  }

  async confirmAndDeleteForContact(identifier: string, code: string) {
    const { contact, user } = await this.findUserByDeletionContact(identifier);
    if (!user || user.status !== 'active') {
      throw new UnauthorizedException('Aloqa ma’lumoti yoki tasdiqlash kodi noto‘g‘ri');
    }
    return this.confirmAndDelete(user.id, code, contact.channel);
  }

  async requestCode(userId: string) {
    const user = await this.users.findOne({ where: { id: userId } });
    this.assertDeletableUser(user as User);
    await this.assertBillingAllowsDeletion(userId);

    if (user!.telegramSubject && this.telegramBot) {
      const telegramUserId = Number(user!.telegramSubject);
      if (!Number.isSafeInteger(telegramUserId) || telegramUserId <= 0) {
        throw new ForbiddenException('Telegram hisobingiz tasdiqlash uchun yaroqsiz. Yordam xizmatiga murojaat qiling.');
      }
      try {
        await this.emailAuth.issueTelegramAccountDeletionCode(
          user!.telegramSubject,
          (code) => this.telegramBot!.sendAccountDeletionCode(telegramUserId, code),
        );
      } catch (error) {
        if (error instanceof ForbiddenException) {
          return {
            channel: 'telegram' as DeletionChannel,
            destination: 'Telegram bot',
            botUrl: this.telegramBot.getStartUrl('delete_account'),
            requiresBotStart: true,
            expiresInSeconds: 0,
            message: error.message,
          };
        }
        throw error;
      }
      return {
        channel: 'telegram' as DeletionChannel,
        destination: 'Telegram bot',
        botUrl: this.telegramBot.getStartUrl('delete_account'),
        expiresInSeconds: 300,
        message: 'Tasdiqlash kodi Telegram botingizga yuborildi.',
      };
    }

    if (!user!.telegramSubject && this.telegramBot?.isConfigured()) {
      const sessionId = randomBytes(24).toString('base64url');
      const now = new Date();
      await this.telegramSessions.createQueryBuilder()
        .update(TelegramBotAuthSession)
        .set({ consumedAt: now })
        .where('"userId" = :userId', { userId })
        .andWhere('purpose = :purpose', { purpose: 'account_deletion' })
        .andWhere('"consumedAt" IS NULL')
        .execute();
      await this.telegramSessions.save(this.telegramSessions.create({
        sessionHash: createHash('sha256').update(sessionId).digest('hex'),
        purpose: 'account_deletion',
        userId,
        telegramUserId: null,
        phoneNumber: null,
        codeHash: null,
        firstName: null,
        lastName: null,
        telegramUsername: null,
        attempts: 0,
        expiresAt: new Date(now.getTime() + 10 * 60_000),
        verifiedAt: null,
        consumedAt: null,
      }));
      return {
        channel: 'telegram' as DeletionChannel,
        destination: 'Telegram bot',
        botUrl: this.telegramBot.getStartUrl(`delete_${sessionId}`),
        requiresBotStart: true,
        expiresInSeconds: 600,
        message: 'Telegram botni oching. Bot sizga 6 xonali tasdiqlash kodini yuboradi.',
      };
    }

    if (user!.email && user!.emailVerifiedAt) {
      await this.emailAuth.issueAccountDeletionCode(user!.email);
      return {
        channel: 'email' as DeletionChannel,
        destination: this.maskEmail(user!.email),
        expiresInSeconds: 600,
        message: 'Akkauntni o‘chirish kodi tasdiqlangan emailingizga yuborildi.',
      };
    }

    if (user!.phoneNumber && user!.phoneVerifiedAt) {
      await this.otp.issue(user!.phoneNumber, 'account_deletion');
      return {
        channel: 'phone' as DeletionChannel,
        destination: this.maskPhone(user!.phoneNumber),
        expiresInSeconds: 300,
        message: 'Akkauntni o‘chirish kodi tasdiqlangan telefon raqamingizga yuborildi.',
      };
    }

    throw new ForbiddenException('Akkauntni o‘chirish uchun avval email yoki telefon raqamingizni tasdiqlang.');
  }

  private async verifyUnlinkedTelegramDeletion(userId: string, code: string): Promise<void> {
    const session = await this.telegramSessions.createQueryBuilder('session')
      .where('session.userId = :userId', { userId })
      .andWhere('session.purpose = :purpose', { purpose: 'account_deletion' })
      .andWhere('session.telegramUserId IS NOT NULL')
      .andWhere('session.verifiedAt IS NOT NULL')
      .andWhere('session.consumedAt IS NULL')
      .andWhere('session.expiresAt > :now', { now: new Date() })
      .orderBy('session.createdAt', 'DESC')
      .getOne();
    if (!session?.telegramUserId) {
      throw new UnauthorizedException('Telegram botdan olingan tasdiqlash kodi topilmadi yoki muddati tugagan.');
    }
    await this.emailAuth.verifyTelegramAccountDeletionCode(session.telegramUserId, code);
    session.consumedAt = new Date();
    await this.telegramSessions.save(session);
  }

  async confirmAndDelete(userId: string, code: string, channel?: DeletionChannel) {
    const user = await this.users.findOne({ where: { id: userId } });
    this.assertDeletableUser(user as User);
    await this.assertBillingAllowsDeletion(userId);

    if (channel === 'telegram') {
      if (user!.telegramSubject) {
        await this.emailAuth.verifyTelegramAccountDeletionCode(user!.telegramSubject, code);
      } else {
        await this.verifyUnlinkedTelegramDeletion(userId, code);
      }
    } else if (!channel && this.telegramBot && user!.telegramSubject) {
      await this.emailAuth.verifyTelegramAccountDeletionCode(user!.telegramSubject, code);
    } else if (!channel && this.telegramBot && !user!.telegramSubject) {
      const sessionExists = await this.telegramSessions.createQueryBuilder('session')
        .where('session.userId = :userId', { userId })
        .andWhere('session.purpose = :purpose', { purpose: 'account_deletion' })
        .andWhere('session.telegramUserId IS NOT NULL')
        .andWhere('session.verifiedAt IS NOT NULL')
        .andWhere('session.consumedAt IS NULL')
        .andWhere('session.expiresAt > :now', { now: new Date() })
        .getCount();
      if (sessionExists > 0) {
        await this.verifyUnlinkedTelegramDeletion(userId, code);
      } else if (user!.email && user!.emailVerifiedAt) {
        const verifiedEmail = await this.emailAuth.verifyAccountDeletionCode(user!.email, code);
        if (verifiedEmail !== user!.email) throw new UnauthorizedException('Tasdiqlash kodi noto‘g‘ri yoki muddati tugagan');
      } else if (user!.phoneNumber && user!.phoneVerifiedAt) {
        const verifiedPhone = await this.otp.verify(user!.phoneNumber, 'account_deletion', code);
        if (verifiedPhone !== user!.phoneNumber) throw new UnauthorizedException('Tasdiqlash kodi noto‘g‘ri yoki muddati tugagan');
      } else {
        throw new ForbiddenException('Akkauntni o‘chirish uchun tasdiqlangan aloqa manzili kerak.');
      }
    } else if (channel === 'email' || (!channel && user!.email && user!.emailVerifiedAt)) {
      if (!user!.email || !user!.emailVerifiedAt) throw new ForbiddenException('Tasdiqlangan email manzili kerak.');
      const verifiedEmail = await this.emailAuth.verifyAccountDeletionCode(user!.email, code);
      if (verifiedEmail !== user!.email) throw new UnauthorizedException('Tasdiqlash kodi noto‘g‘ri yoki muddati tugagan');
    } else if (channel === 'phone' || (!channel && user!.phoneNumber && user!.phoneVerifiedAt)) {
      if (!user!.phoneNumber || !user!.phoneVerifiedAt) throw new ForbiddenException('Tasdiqlangan telefon raqami kerak.');
      const verifiedPhone = await this.otp.verify(user!.phoneNumber, 'account_deletion', code);
      if (verifiedPhone !== user!.phoneNumber) throw new UnauthorizedException('Tasdiqlash kodi noto‘g‘ri yoki muddati tugagan');
    } else {
      throw new ForbiddenException('Akkauntni o‘chirish uchun tasdiqlangan aloqa manzili kerak.');
    }

    const tombstoneId = randomUUID();
    const tombstoneUsername = `deleted_${randomBytes(10).toString('hex')}`;
    const unusablePasswordHash = await bcrypt.hash(randomBytes(32).toString('hex'), 10);

    await this.dataSource.transaction(async (manager) => {
      // Match the lock order used by BattleService and payment activation:
      // dependent transaction rows first, then the account row. This avoids
      // deadlocks while an active match or payment is finishing.
      // Preserve aggregate Battle history without retaining this account's score payload.
      await manager.query(`
        UPDATE battle_matches SET
          status = CASE WHEN status IN ('waiting', 'matched', 'active') THEN 'cancelled' ELSE status END,
          "finishedAt" = CASE WHEN status IN ('waiting', 'matched', 'active') THEN now() ELSE "finishedAt" END,
          "winnerId" = CASE WHEN "winnerId" = $1 THEN NULL ELSE "winnerId" END,
          scores = COALESCE(scores, '{}'::jsonb) - $1::text,
          "rankChanges" = COALESCE("rankChanges", '{}'::jsonb) - $1::text,
          "questionResults" = CASE
            WHEN "playerOneId" = $1 OR "playerTwoId" = $1 THEN '[]'::jsonb
            ELSE "questionResults"
          END
        WHERE "playerOneId" = $1 OR "playerTwoId" = $1 OR "winnerId" = $1
      `, [userId]);

      // Keep only minimal pseudonymous financial/audit rows for reconciliation.
      await manager.query(
        'UPDATE subscription_payments SET "providerPayload" = NULL WHERE "userId" = $1',
        [userId],
      );

      const locked = await manager.query(
        'SELECT id, status, role, "zcBalance" FROM users WHERE id = $1 FOR UPDATE',
        [userId],
      ) as Array<{ id: string; status: string; role: string; zcBalance: number | string }>;
      if (!locked.length || locked[0].status !== 'active') {
        throw new UnauthorizedException('Akkaunt avval o‘chirilgan yoki faol emas.');
      }
      if (locked[0].role !== 'user') {
        throw new ForbiddenException('Administrator akkauntini ilova orqali o‘chirib bo‘lmaydi.');
      }

      const pendingRenewals = await manager.query(
        `SELECT COUNT(*)::int AS count FROM user_subscriptions
         WHERE "userId" = $1 AND status = 'active' AND "autoRenew" = true
           AND ("expiresAt" IS NULL OR "expiresAt" > now())`,
        [userId],
      ) as Array<{ count: number }>;
      if (Number(pendingRenewals[0]?.count ?? 0) > 0) {
        throw new ConflictException('Akkauntni o‘chirishdan oldin avtomatik yangilanadigan obunani Google Play yoki tegishli to‘lov xizmatida bekor qiling. Akkauntni o‘chirish tashqi obunani bekor qilmaydi.');
      }

      const pendingPayments = await manager.query(
        `SELECT COUNT(*)::int AS count FROM subscription_payments
         WHERE "userId" = $1 AND status = 'pending'`,
        [userId],
      ) as Array<{ count: number }>;
      if (Number(pendingPayments[0]?.count ?? 0) > 0) {
        throw new ConflictException('Hisobingizda yakunlanmagan to‘lov bor. To‘lov yakunlangach yoki bekor qilingach qayta urinib ko‘ring.');
      }

      await this.queueOwnedMediaForDeletion(manager, userId);

      // Remove descendants first because community tables intentionally use RESTRICT.
      await manager.query(`
        WITH RECURSIVE comment_tree AS (
          SELECT id FROM community_post_comments WHERE "authorId" = $1
          UNION
          SELECT child.id FROM community_post_comments child
          INNER JOIN comment_tree parent ON child."parentId" = parent.id
        )
        DELETE FROM community_post_comments comment
        WHERE comment."postId" IN (SELECT id FROM community_posts WHERE "authorId" = $1)
           OR comment.id IN (SELECT id FROM comment_tree)
      `, [userId]);
      await manager.query(`
        DELETE FROM community_post_likes
        WHERE "userId" = $1 OR "postId" IN (SELECT id FROM community_posts WHERE "authorId" = $1)
      `, [userId]);
      await manager.query(`
        DELETE FROM community_post_saves
        WHERE "userId" = $1 OR "postId" IN (SELECT id FROM community_posts WHERE "authorId" = $1)
      `, [userId]);
      await manager.query(`
        DELETE FROM community_story_views
        WHERE "viewerId" = $1 OR "storyId" IN (SELECT id FROM community_stories WHERE "authorId" = $1)
      `, [userId]);
      await manager.query(`
        DELETE FROM community_clip_quiz_attempts
        WHERE user_id = $1 OR quiz_id IN (
          SELECT id FROM community_clip_quizzes
          WHERE author_id = $1 OR post_id IN (SELECT id FROM community_posts WHERE "authorId" = $1)
        )
      `, [userId]);
      await manager.query(`
        DELETE FROM community_clip_quizzes
        WHERE author_id = $1 OR post_id IN (SELECT id FROM community_posts WHERE "authorId" = $1)
      `, [userId]);

      // Direct-message content and attachments involving this account are erased.
      await manager.query('DELETE FROM direct_messages WHERE "senderId" = $1 OR "recipientId" = $1', [userId]);
      await manager.query('DELETE FROM direct_conversations WHERE "participantOneId" = $1 OR "participantTwoId" = $1', [userId]);

      // Group content owned by the account is removed; other groups remain intact.
      await manager.query(`
        DELETE FROM community_group_task_completions
        WHERE user_id = $1 OR task_id IN (
          SELECT id FROM community_group_tasks
          WHERE creator_id = $1 OR group_id IN (SELECT id FROM community_groups WHERE owner_id = $1)
        )
      `, [userId]);
      await manager.query(`
        DELETE FROM community_group_messages
        WHERE author_id = $1 OR group_id IN (SELECT id FROM community_groups WHERE owner_id = $1)
      `, [userId]);
      await manager.query(`
        DELETE FROM community_group_tasks
        WHERE creator_id = $1 OR group_id IN (SELECT id FROM community_groups WHERE owner_id = $1)
      `, [userId]);
      await manager.query(`
        DELETE FROM community_group_members
        WHERE user_id = $1 OR group_id IN (SELECT id FROM community_groups WHERE owner_id = $1)
      `, [userId]);
      await manager.query('DELETE FROM community_groups WHERE owner_id = $1', [userId]);

      await manager.query(`
        UPDATE community_questions SET best_answer_id = NULL
        WHERE best_answer_id IN (SELECT id FROM community_answers WHERE author_id = $1)
      `, [userId]);
      await manager.query(`
        DELETE FROM community_answers
        WHERE author_id = $1 OR question_id IN (SELECT id FROM community_questions WHERE author_id = $1)
      `, [userId]);
      await manager.query('DELETE FROM community_questions WHERE author_id = $1', [userId]);

      await manager.query(`
        DELETE FROM community_resource_comments
        WHERE author_id = $1 OR resource_id IN (SELECT id FROM community_resources WHERE author_id = $1)
      `, [userId]);
      await manager.query(`
        DELETE FROM community_resource_ratings
        WHERE user_id = $1 OR resource_id IN (SELECT id FROM community_resources WHERE author_id = $1)
      `, [userId]);
      await manager.query(`
        DELETE FROM community_resource_saves
        WHERE user_id = $1 OR resource_id IN (SELECT id FROM community_resources WHERE author_id = $1)
      `, [userId]);
      await manager.query('DELETE FROM community_resources WHERE author_id = $1', [userId]);
      await manager.query('DELETE FROM community_portfolio_items WHERE author_id = $1', [userId]);
      await manager.query('DELETE FROM community_mentor_profiles WHERE user_id = $1', [userId]);
      await manager.query('DELETE FROM community_mentorship_requests WHERE mentor_id = $1 OR learner_id = $1', [userId]);
      await manager.query(`
        DELETE FROM community_marathon_members
        WHERE user_id = $1 OR marathon_id IN (SELECT id FROM community_marathons WHERE creator_id = $1)
      `, [userId]);
      await manager.query('DELETE FROM community_marathons WHERE creator_id = $1', [userId]);

      await manager.query('DELETE FROM community_posts WHERE "authorId" = $1', [userId]);
      await manager.query('DELETE FROM community_stories WHERE "authorId" = $1', [userId]);
      await manager.query('DELETE FROM user_follows WHERE "followerId" = $1 OR "followedId" = $1', [userId]);
      await manager.query('DELETE FROM user_notifications WHERE "userId" = $1', [userId]);
      await manager.query('DELETE FROM push_devices WHERE "userId" = $1', [userId]);
      await manager.query('DELETE FROM daily_task_progress WHERE "userId" = $1', [userId]);
      await manager.query('DELETE FROM learning_attempts WHERE "userId" = $1', [userId]);
      await manager.query('DELETE FROM learning_web_sessions WHERE "userId" = $1', [userId]);
      await manager.query('DELETE FROM learning_plans WHERE "userId" = $1', [userId]);
      await manager.query('DELETE FROM learning_review_schedules WHERE "userId" = $1', [userId]);
      await manager.query('DELETE FROM learning_notes WHERE "userId" = $1', [userId]);
      await manager.query('DELETE FROM ai_tutor_messages WHERE "userId" = $1', [userId]);
      await manager.query('DELETE FROM ai_tutor_topic_progress WHERE "userId" = $1', [userId]);
      // Keep a non-personal failed-job tombstone so BullMQ workers cannot
      // resurrect queued results after deletion; erase prompts and uploaded files.
      await manager.query(`
        UPDATE ai_generation_jobs SET
          "userId" = NULL,
          status = 'failed',
          payload = '{}'::jsonb,
          result = NULL,
          error = 'Akkaunt o‘chirildi',
          "fileBuffer" = NULL,
          "quotaFeature" = NULL,
          "quotaConsumed" = false,
          "quotaRefunded" = true,
          "idempotencyKey" = NULL,
          "completedAt" = now(),
          "updatedAt" = now()
        WHERE "userId" = $1
      `, [userId]);
      await manager.query('DELETE FROM feature_usage WHERE "userId" = $1', [userId]);
      await manager.query('DELETE FROM auth_oauth_codes WHERE "userId" = $1', [userId]);
      // Refresh-token rows have an explicit FK to users; remove them before the final FK audit.
      await manager.query('DELETE FROM auth_refresh_tokens WHERE "userId" = $1', [userId]);
      await manager.query(
        'DELETE FROM auth_email_codes WHERE email = $1 OR email = $2',
        [user!.email ?? '', user!.telegramSubject ? `telegram:${user!.telegramSubject}` : ''],
      );
      await manager.query('DELETE FROM auth_otps WHERE "phoneNumber" = $1', [user!.phoneNumber ?? '']);
      await manager.query(
        'DELETE FROM telegram_bot_auth_sessions WHERE "telegramUserId" = $1 OR "phoneNumber" = $2 OR "userId" = $3',
        [user!.telegramSubject ?? '', user!.phoneNumber ?? '', userId],
      );

      const financialYears = await manager.query(`
        SELECT MAX(financial_year)::int AS last_year FROM (
          SELECT EXTRACT(YEAR FROM "createdAt")::int AS financial_year FROM subscription_payments WHERE "userId" = $1
          UNION ALL SELECT EXTRACT(YEAR FROM "createdAt")::int FROM zc_transactions WHERE "userId" = $1
          UNION ALL SELECT EXTRACT(YEAR FROM "purchasedAt")::int FROM zc_store_items WHERE "userId" = $1
          UNION ALL SELECT EXTRACT(YEAR FROM "createdAt")::int FROM user_subscriptions WHERE "userId" = $1
          UNION ALL SELECT CASE WHEN $2::integer > 0 THEN EXTRACT(YEAR FROM now())::int ELSE NULL END
        ) financial_records
      `, [userId, Number(locked[0].zcBalance ?? 0)]) as Array<{ last_year: number | null }>;
      const lastFinancialYear = Number(financialYears[0]?.last_year ?? 0);
      // Keep accounting records through five full years after their reporting year.
      const retentionUntil = lastFinancialYear ? new Date(Date.UTC(lastFinancialYear + 6, 0, 1)) : new Date();
      // Create a fresh, non-login tombstone identity for retained audit rows.
      // The original user ID is then removed so stale JWTs and in-flight writes
      // that still carry it cannot attach new records to the deleted account.
      await manager.query(`
        INSERT INTO users (
          id, "displayName", username, email, "emailVerifiedAt", "phoneNumber",
          "phoneVerifiedAt", "googleSubject", "telegramSubject", "passwordHash",
          role, status, xp, "rankPoints", "zcBalance", level, "avatarUrl", bio,
          "profileFrame", "profileBackground", "avatarDecoration", "profileBadge",
          "createdAt", "updatedAt", "accountDeletedAt", "accountRetentionUntil"
        ) VALUES (
          $1, 'O‘chirilgan akkaunt', $2, NULL, NULL, NULL,
          NULL, NULL, NULL, $3, 'user', 'deleted', 0, 0, $4, 1, NULL, NULL,
          NULL, NULL, NULL, NULL, $5, now(), now(), $6
        )
      `, [tombstoneId, tombstoneUsername, unusablePasswordHash, Number(locked[0].zcBalance ?? 0), user!.createdAt, retentionUntil]);

      // Preserve non-personal virtual wallet and subscription audit rows under
      // the tombstone identity. Their entitlements are no longer accessible.
      await manager.query('UPDATE zc_store_items SET "userId" = $2 WHERE "userId" = $1', [userId, tombstoneId]);
      await manager.query(`
        UPDATE user_subscriptions SET
          "userId" = $2,
          status = CASE WHEN status IN ('active', 'pending') THEN 'expired' ELSE status END,
          "autoRenew" = false,
          "expiresAt" = CASE WHEN "expiresAt" IS NULL OR "expiresAt" > now() THEN now() ELSE "expiresAt" END,
          "updatedAt" = now()
        WHERE "userId" = $1
      `, [userId, tombstoneId]);

      // Preserve only the minimum pseudonymous audit links.
      await manager.query('UPDATE subscription_payments SET "userId" = $2 WHERE "userId" = $1', [userId, tombstoneId]);
      await manager.query('UPDATE zc_transactions SET "userId" = $2 WHERE "userId" = $1', [userId, tombstoneId]);
      await manager.query(`
        UPDATE battle_matches SET
          "playerOneId" = CASE WHEN "playerOneId" = $1 THEN $2 ELSE "playerOneId" END,
          "playerTwoId" = CASE WHEN "playerTwoId" = $1 THEN $2 ELSE "playerTwoId" END,
          "winnerId" = CASE WHEN "winnerId" = $1 THEN $2 ELSE "winnerId" END
        WHERE "playerOneId" = $1 OR "playerTwoId" = $1 OR "winnerId" = $1
      `, [userId, tombstoneId]);

      // Discover every FK that still points at users. If any unhandled personal
      // row remains, abort the whole transaction rather than leave partial data.
      const references = await manager.query(`
        SELECT ns.nspname AS schema_name, rel.relname AS table_name,
               array_agg(att.attname ORDER BY key_column.ordinality) AS columns
        FROM pg_constraint fk
        JOIN pg_class rel ON rel.oid = fk.conrelid
        JOIN pg_namespace ns ON ns.oid = rel.relnamespace
        JOIN LATERAL unnest(fk.conkey) WITH ORDINALITY AS key_column(attnum, ordinality) ON TRUE
        JOIN pg_attribute att ON att.attrelid = rel.oid AND att.attnum = key_column.attnum
        WHERE fk.contype = 'f' AND fk.confrelid = 'public.users'::regclass
          AND ns.nspname = 'public'
        GROUP BY ns.nspname, rel.relname
      `) as Array<{ schema_name: string; table_name: string; columns: string[] }>;
      const quoteIdentifier = (value: string) => '"' + value.replaceAll('"', '""') + '"';
      for (const reference of references) {
        const predicates = reference.columns.map((column) => quoteIdentifier(column) + ' = $1').join(' OR ');
        const remaining = await manager.query(
          'SELECT COUNT(*)::int AS count FROM ' + quoteIdentifier(reference.schema_name) + '.' + quoteIdentifier(reference.table_name) + ' WHERE ' + predicates,
          [userId],
        ) as Array<{ count: number }>;
        if (Number(remaining[0]?.count ?? 0) > 0) {
          this.logger.error('Account deletion blocked by an unhandled user foreign-key reference: ' + reference.table_name);
          throw new ConflictException('Akkauntga bog‘langan ayrim ma’lumotlar xavfsiz o‘chirilmagan. So‘rov bekor qilindi; yordam xizmatiga murojaat qiling.');
        }
      }

      await manager.query('DELETE FROM users WHERE id = $1', [userId]);
    });

    void this.processPendingMediaCleanup();
    void this.processExpiredRetention();
    return {
      deleted: true,
      message: 'Akkauntingiz o‘chirildi. Qonuniy moliyaviy va audit yozuvlari psevdonimlashtirilgan holda saqlanishi mumkin.',
    };
  }

  private async queueOwnedMediaForDeletion(manager: { query: (sql: string, parameters?: unknown[]) => Promise<unknown> }, userId: string) {
    const prefix = `community/${userId}/%`;
    const rows = await manager.query(`
      SELECT "mediaKey" AS key FROM community_posts WHERE "authorId" = $1 AND "mediaKey" IS NOT NULL
      UNION
      SELECT "mediaKey" AS key FROM community_stories WHERE "authorId" = $1
      UNION
      SELECT "mediaKey" AS key FROM direct_messages
        WHERE ("senderId" = $1 OR "recipientId" = $1) AND "mediaKey" LIKE $2
      UNION
      SELECT media_key AS key FROM community_questions WHERE author_id = $1 AND media_key IS NOT NULL
      UNION
      SELECT file_key AS key FROM community_resources WHERE author_id = $1
      UNION
      SELECT "avatarUrl" AS key FROM users WHERE id = $1 AND "avatarUrl" LIKE $2
    `, [userId, prefix]) as Array<{ key: string | null }>;

    const keys = new Set<string>();
    for (const row of rows) {
      const key = row.key;
      if (!key || !key.startsWith(`community/${userId}/`)) continue;
      keys.add(key);
      if (/\.(?:mp4|mov|webm)$/i.test(key)) {
        keys.add(key.replace(/\.[^.]+$/, '.playable.mp4'));
        keys.add(key.replace(/\.[^.]+$/, '.poster.jpg'));
      }
    }
    for (const key of keys) {
      await manager.query(
        'INSERT INTO account_deletion_media_cleanup ("mediaKey") VALUES ($1) ON CONFLICT ("mediaKey") DO NOTHING',
        [key],
      );
    }
    // Also remove unattached uploads that never made it into a content row.
    // Keep retrying if object storage is temporarily unavailable.
    await manager.query(
      'INSERT INTO account_deletion_media_cleanup ("mediaKey", "isPrefix") VALUES ($1, true) ON CONFLICT ("mediaKey") DO UPDATE SET "isPrefix" = true',
      ['community/' + userId + '/'],
    );
  }

  private async processExpiredRetention() {
    if (this.retentionBusy || process.env.AI_WORKER_PROCESS === 'true') return;
    this.retentionBusy = true;
    try {
      const expired = await this.dataSource.query(
        "SELECT id FROM users WHERE id <> $1 AND status = $2 AND \"accountRetentionUntil\" IS NOT NULL AND \"accountRetentionUntil\" <= now() ORDER BY \"accountRetentionUntil\" ASC LIMIT 25",
        [GLOBAL_DELETED_USER_ID, 'deleted'],
      ) as Array<{ id: string }>;
      for (const item of expired) {
        try {
          await this.dataSource.transaction(async (manager) => {
            const locked = await manager.query(
              "SELECT id FROM users WHERE id = $1 AND status = $2 AND \"accountRetentionUntil\" <= now() FOR UPDATE",
              [item.id, 'deleted'],
            ) as Array<{ id: string }>;
            if (!locked.length) return;
            // Retain other players' Battle rows with a shared, non-personal identity.
            await manager.query(
              "UPDATE battle_matches SET \"playerOneId\" = CASE WHEN \"playerOneId\" = $1 THEN $2 ELSE \"playerOneId\" END, \"playerTwoId\" = CASE WHEN \"playerTwoId\" = $1 THEN $2 ELSE \"playerTwoId\" END, \"winnerId\" = CASE WHEN \"winnerId\" = $1 THEN NULL ELSE \"winnerId\" END, scores = COALESCE(scores, '{}'::jsonb) - $1::text, \"rankChanges\" = COALESCE(\"rankChanges\", '{}'::jsonb) - $1::text, \"questionResults\" = CASE WHEN \"playerOneId\" = $1 OR \"playerTwoId\" = $1 THEN '[]'::jsonb ELSE \"questionResults\" END WHERE \"playerOneId\" = $1 OR \"playerTwoId\" = $1 OR \"winnerId\" = $1",
              [item.id, GLOBAL_DELETED_USER_ID],
            );
            await manager.query("DELETE FROM subscription_payments WHERE \"userId\" = $1", [item.id]);
            await manager.query("DELETE FROM zc_transactions WHERE \"userId\" = $1", [item.id]);
            await manager.query("DELETE FROM zc_store_items WHERE \"userId\" = $1", [item.id]);
            await manager.query("DELETE FROM user_subscriptions WHERE \"userId\" = $1", [item.id]);
            // FK constraints are the final safety check; any missed dependency rolls back.
            await manager.query("DELETE FROM users WHERE id = $1", [item.id]);
          });
        } catch {
          this.logger.warn('Muddati tugagan akkaunt audit yozuvlarini tozalash keyingi davrga qoldirildi.');
        }
      }
    } catch {
      this.logger.warn('Akkaunt audit ma’lumotlari saqlash muddatini tekshirib bo‘lmadi.');
    } finally {
      this.retentionBusy = false;
    }
  }

  private async processPendingMediaCleanup() {
    if (this.cleanupBusy) return;
    this.cleanupBusy = true;
    try {
      const jobs = await this.dataSource.query(
        `SELECT id, "mediaKey", attempts, "isPrefix" FROM account_deletion_media_cleanup
         WHERE "nextAttemptAt" <= now() ORDER BY "createdAt" ASC LIMIT 25`,
      ) as Array<{ id: string; mediaKey: string; attempts: number; isPrefix: boolean }>;
      for (const job of jobs) {
        try {
          if (job.isPrefix) await this.storage.deleteUserMediaPrefix(job.mediaKey);
          else await this.storage.delete(job.mediaKey);
          await this.dataSource.query('DELETE FROM account_deletion_media_cleanup WHERE id = $1', [job.id]);
        } catch {
          await this.dataSource.query(
            `UPDATE account_deletion_media_cleanup
             SET attempts = attempts + 1,
                 "nextAttemptAt" = now() + (LEAST(3600, 30 * power(2, LEAST(attempts, 7))) * interval '1 second')
             WHERE id = $1`,
            [job.id],
          );
          this.logger.warn('Akkaunt o‘chirish media faylini tozalash navbatida qayta urinish rejalashtirildi.');
        }
      }
    } catch {
      this.logger.warn('Akkaunt o‘chirish media navbatini tekshirib bo‘lmadi.');
    } finally {
      this.cleanupBusy = false;
    }
  }
}
