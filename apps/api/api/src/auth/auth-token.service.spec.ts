import { UnauthorizedException } from '@nestjs/common';
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { AuthTokenService } from './auth-token.service';
import { AuthRefreshToken } from './entities/auth-refresh-token.entity';
import { User } from '../users/entities/user.entity';

describe('AuthTokenService', () => {
  const user = {
    id: 'user-1',
    username: 'tester',
    status: 'active',
    tokenVersion: 2,
  } as User;

  const makeService = (options: {
    current?: Partial<AuthRefreshToken> | null;
  } = {}) => {
    const lookup = {
      addSelect: jest.fn().mockReturnThis(),
      setLock: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      getOne: jest.fn().mockResolvedValue(options.current === undefined
        ? null
        : options.current),
    };
    const update = {
      update: jest.fn().mockReturnThis(),
      set: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      execute: jest.fn().mockResolvedValue({ affected: 1 }),
    };
    const tokenRepository = {
      create: jest.fn((value: any) => value),
      save: jest.fn(async (value: any) => value),
      createQueryBuilder: jest.fn()
        .mockReturnValueOnce(lookup)
        .mockReturnValue(update),
    };
    const userRepository = {
      findOne: jest.fn().mockResolvedValue(user),
    };
    const manager = {
      getRepository: jest.fn((entity: any) => entity === AuthRefreshToken ? tokenRepository : userRepository),
      createQueryBuilder: jest.fn().mockReturnValue(update),
    };
    const dataSource = {
      transaction: jest.fn(async (callback: any) => callback(manager)),
    };
    const jwt = { signAsync: jest.fn().mockResolvedValue('signed-access-token') };
    const service = new AuthTokenService(
      tokenRepository as any,
      dataSource as any,
      jwt as any,
    );
    return { service, tokenRepository, userRepository, dataSource, jwt, lookup, update };
  };

  it('stores only a SHA-256 hash of a newly issued refresh token', async () => {
    const { service, tokenRepository, jwt } = makeService();
    const result = await service.issue(user);

    expect(result.accessToken).toBe('signed-access-token');
    expect(result.refreshToken).toHaveLength(43);
    expect(tokenRepository.save).toHaveBeenCalledTimes(1);
    const stored = tokenRepository.save.mock.calls[0][0];
    expect(stored.tokenHash).toHaveLength(64);
    expect(stored.tokenHash).not.toBe(result.refreshToken);
    expect(stored.tokenVersion).toBe(2);
    expect(jwt.signAsync).toHaveBeenCalledWith(
      { sub: user.id, username: user.username, tokenVersion: 2 },
      { expiresIn: 604800 },
    );
  });

  it('rotates a valid refresh token and preserves its device family', async () => {
    const current = {
      id: 'refresh-1',
      userId: user.id,
      familyId: 'family-1',
      tokenVersion: 2,
      expiresAt: new Date(Date.now() + 60_000),
      usedAt: null,
      revokedAt: null,
    } as AuthRefreshToken;
    const { service, tokenRepository, userRepository } = makeService({ current });

    const result = await service.rotate('a'.repeat(43));

    expect(result.accessToken).toBe('signed-access-token');
    expect(result.refreshToken).toHaveLength(43);
    expect(current.usedAt).toBeInstanceOf(Date);
    expect(tokenRepository.save).toHaveBeenCalledTimes(2);
    expect(tokenRepository.save.mock.calls[1][0].familyId).toBe('family-1');
    expect(userRepository.findOne).toHaveBeenCalledWith({ where: { id: user.id } });
  });

  it('revokes a token family when a previously used refresh token is replayed', async () => {
    const current = {
      id: 'refresh-1',
      familyId: 'family-1',
      usedAt: new Date(),
    } as AuthRefreshToken;
    const { service, update } = makeService({ current });

    await expect(service.rotate('b'.repeat(43))).rejects.toBeInstanceOf(UnauthorizedException);
    expect(update.update).toHaveBeenCalledWith(AuthRefreshToken);
    expect(update.execute).toHaveBeenCalled();
  });

  it('rejects malformed refresh tokens without touching the database', async () => {
    const { service, dataSource } = makeService();

    await expect(service.rotate('short')).rejects.toBeInstanceOf(UnauthorizedException);
    expect(dataSource.transaction).not.toHaveBeenCalled();
  });
});
