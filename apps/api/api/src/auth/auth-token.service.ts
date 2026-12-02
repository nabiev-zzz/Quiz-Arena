import { Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { JwtService } from '@nestjs/jwt';
import { DataSource, IsNull, MoreThan, Repository } from 'typeorm';
import { createHash, randomBytes, randomUUID } from 'node:crypto';

import { User } from '../users/entities/user.entity';
import { AuthRefreshToken } from './entities/auth-refresh-token.entity';

const REFRESH_TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const ACCESS_TOKEN_TTL_SECONDS = 7 * 24 * 60 * 60;

@Injectable()
export class AuthTokenService {
  constructor(
    @InjectRepository(AuthRefreshToken)
    private readonly refreshTokens: Repository<AuthRefreshToken>,
    private readonly dataSource: DataSource,
    private readonly jwt: JwtService,
  ) {}

  private hash(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  private async createAccessToken(user: User): Promise<string> {
    return this.jwt.signAsync(
      { sub: user.id, username: user.username, tokenVersion: user.tokenVersion ?? 0 },
      { expiresIn: ACCESS_TOKEN_TTL_SECONDS },
    );
  }

  async issue(user: User) {
    const accessToken = await this.createAccessToken(user);
    const refreshToken = randomBytes(32).toString('base64url');
    await this.refreshTokens.save(this.refreshTokens.create({
      userId: user.id,
      familyId: randomUUID(),
      tokenHash: this.hash(refreshToken),
      tokenVersion: user.tokenVersion ?? 0,
      expiresAt: new Date(Date.now() + REFRESH_TOKEN_TTL_MS),
      usedAt: null,
      revokedAt: null,
    }));

    return {
      accessToken,
      refreshToken,
      expiresIn: ACCESS_TOKEN_TTL_SECONDS,
      refreshExpiresIn: Math.floor(REFRESH_TOKEN_TTL_MS / 1000),
    };
  }

  async rotate(rawToken: string) {
    if (typeof rawToken !== 'string' || rawToken.length < 32 || rawToken.length > 256) {
      throw new UnauthorizedException('Refresh token noto‘g‘ri yoki muddati tugagan');
    }

    const tokenHash = this.hash(rawToken);
    const outcome = await this.dataSource.transaction(async (manager) => {
      const repository = manager.getRepository(AuthRefreshToken);
      const current = await repository.createQueryBuilder('token')
        .addSelect('token.tokenHash')
        .setLock('pessimistic_write')
        .where('token.tokenHash = :tokenHash', { tokenHash })
        .getOne();

      if (!current) return { error: 'invalid' as const };
      if (current.usedAt) {
        await repository.createQueryBuilder()
          .update(AuthRefreshToken)
          .set({ revokedAt: () => 'CURRENT_TIMESTAMP' })
          .where('"familyId" = :familyId AND "revokedAt" IS NULL', { familyId: current.familyId })
          .execute();
        return { error: 'reused' as const };
      }
      if (current.revokedAt || current.expiresAt.getTime() <= Date.now()) {
        return { error: 'invalid' as const };
      }

      const user = await manager.getRepository(User).findOne({ where: { id: current.userId } });
      if (!user || user.status !== 'active' || (user.tokenVersion ?? 0) !== current.tokenVersion) {
        await repository.createQueryBuilder()
          .update(AuthRefreshToken)
          .set({ revokedAt: () => 'CURRENT_TIMESTAMP' })
          .where('"familyId" = :familyId AND "revokedAt" IS NULL', { familyId: current.familyId })
          .execute();
        return { error: 'invalid' as const };
      }

      current.usedAt = new Date();
      await repository.save(current);

      const nextRefreshToken = randomBytes(32).toString('base64url');
      await repository.save(repository.create({
        userId: user.id,
        familyId: current.familyId,
        tokenHash: this.hash(nextRefreshToken),
        tokenVersion: user.tokenVersion ?? 0,
        expiresAt: new Date(Date.now() + REFRESH_TOKEN_TTL_MS),
        usedAt: null,
        revokedAt: null,
      }));

      return {
        accessToken: await this.createAccessToken(user),
        refreshToken: nextRefreshToken,
        expiresIn: ACCESS_TOKEN_TTL_SECONDS,
        refreshExpiresIn: Math.floor(REFRESH_TOKEN_TTL_MS / 1000),
      };
    });

    if ('error' in outcome) {
      throw new UnauthorizedException(
        outcome.error === 'reused'
          ? 'Refresh token qayta ishlatilgan. Qayta tizimga kiring.'
          : 'Refresh token noto‘g‘ri yoki muddati tugagan',
      );
    }
    return outcome;
  }

  async revoke(rawToken: string | undefined): Promise<void> {
    if (typeof rawToken !== 'string' || rawToken.length < 32 || rawToken.length > 256) return;
    const current = await this.refreshTokens.createQueryBuilder('token')
      .addSelect('token.tokenHash')
      .where('token.tokenHash = :tokenHash', { tokenHash: this.hash(rawToken) })
      .getOne();
    if (!current) return;
    await this.refreshTokens.createQueryBuilder()
      .update(AuthRefreshToken)
      .set({ revokedAt: () => 'CURRENT_TIMESTAMP' })
      .where('"familyId" = :familyId AND "revokedAt" IS NULL', { familyId: current.familyId })
      .execute();
  }

  async listSessions(userId: string) {
    const sessions = await this.refreshTokens.find({
      where: { userId, usedAt: IsNull(), revokedAt: IsNull(), expiresAt: MoreThan(new Date()) },
      select: { id: true, createdAt: true, expiresAt: true },
      order: { createdAt: 'DESC' },
    });

    return sessions.map((session) => ({
      id: session.id,
      createdAt: session.createdAt,
      expiresAt: session.expiresAt,
    }));
  }

  async revokeSession(userId: string, sessionId: string): Promise<void> {
    const session = await this.refreshTokens.findOne({
      where: { id: sessionId, userId, usedAt: IsNull(), revokedAt: IsNull(), expiresAt: MoreThan(new Date()) },
      select: { id: true, familyId: true },
    });
    if (!session) throw new NotFoundException('Faol sessiya topilmadi');

    await this.refreshTokens.createQueryBuilder()
      .update(AuthRefreshToken)
      .set({ revokedAt: () => 'CURRENT_TIMESTAMP' })
      .where('"userId" = :userId AND "familyId" = :familyId AND "revokedAt" IS NULL', {
        userId,
        familyId: session.familyId,
      })
      .execute();
  }

  async revokeAll(userId: string): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      await manager.createQueryBuilder()
        .update(User)
        .set({ tokenVersion: () => '"tokenVersion" + 1' })
        .where('id = :userId', { userId })
        .execute();
      await manager.createQueryBuilder()
        .update(AuthRefreshToken)
        .set({ revokedAt: () => 'CURRENT_TIMESTAMP' })
        .where('"userId" = :userId AND "revokedAt" IS NULL', { userId })
        .execute();
    });
  }
}
