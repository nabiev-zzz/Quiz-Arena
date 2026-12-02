import { UnauthorizedException } from '@nestjs/common';
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { JwtStrategy } from './jwt.strategy';

describe('JwtStrategy token version revocation', () => {
  const activeUser = {
    id: 'user-1',
    displayName: 'Test User',
    username: 'test_user',
    email: null,
    role: 'user' as const,
    status: 'active' as const,
    tokenVersion: 0,
  };

  let strategy: JwtStrategy;
  let findOne: ReturnType<typeof jest.fn>;

  beforeEach(() => {
    findOne = jest.fn().mockResolvedValue(activeUser);
    strategy = Object.create(JwtStrategy.prototype) as JwtStrategy;
    Object.defineProperty(strategy, 'userRepository', {
      configurable: true,
      value: { findOne },
    });
  });

  it('accepts a token with the current version', async () => {
    await expect(strategy.validate({
      sub: 'user-1',
      username: 'test_user',
      tokenVersion: 0,
    })).resolves.toMatchObject({ id: 'user-1', username: 'test_user' });
  });

  it('accepts pre-migration tokens for users still on version zero', async () => {
    await expect(strategy.validate({
      sub: 'user-1',
      username: 'test_user',
    })).resolves.toMatchObject({ id: 'user-1' });
  });

  it('rejects a token issued before a password reset', async () => {
    findOne.mockResolvedValue({ ...activeUser, tokenVersion: 1 });

    await expect(strategy.validate({
      sub: 'user-1',
      username: 'test_user',
      tokenVersion: 0,
    })).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('rejects malformed token versions', async () => {
    await expect(strategy.validate({
      sub: 'user-1',
      username: 'test_user',
      tokenVersion: -1,
    })).rejects.toBeInstanceOf(UnauthorizedException);

    expect(findOne).not.toHaveBeenCalled();
  });

  it('still rejects blocked accounts', async () => {
    findOne.mockResolvedValue({ ...activeUser, status: 'blocked' });

    await expect(strategy.validate({
      sub: 'user-1',
      username: 'test_user',
      tokenVersion: 0,
    })).rejects.toBeInstanceOf(UnauthorizedException);
  });
});
