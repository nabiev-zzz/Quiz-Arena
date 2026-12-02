import { NotFoundException } from '@nestjs/common';
import { describe, expect, it, jest } from '@jest/globals';
import { AuthTokenService } from './auth-token.service';

describe('AuthTokenService session management', () => {
  const userId = '11111111-1111-4111-8111-111111111111';
  const sessionId = '22222222-2222-4222-8222-222222222222';

  const makeService = () => {
    const update = {
      update: jest.fn().mockReturnThis(),
      set: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      execute: jest.fn().mockResolvedValue({ affected: 1 }),
    };
    const repository = {
      find: jest.fn().mockResolvedValue([
        { id: sessionId, createdAt: new Date('2026-12-01T10:00:00Z'), expiresAt: new Date('2027-01-01T10:00:00Z') },
      ]),
      findOne: jest.fn().mockResolvedValue({ id: sessionId, familyId: '33333333-3333-4333-8333-333333333333' }),
      createQueryBuilder: jest.fn().mockReturnValue(update),
    };
    const service = new AuthTokenService(repository as any, {} as any, {} as any);
    return { service, repository, update };
  };

  it('lists active session metadata without token hashes', async () => {
    const { service, repository } = makeService();
    const result = await service.listSessions(userId);

    expect(repository.find).toHaveBeenCalledTimes(1);
    const [findOptions] = repository.find.mock.calls[0] as any[];
    expect(findOptions.where.userId).toBe(userId);
    expect(findOptions.where.usedAt._type).toBe('isNull');
    expect(findOptions.where.revokedAt._type).toBe('isNull');
    expect(findOptions.where.expiresAt._type).toBe('moreThan');
    expect(findOptions.select).toEqual({ id: true, createdAt: true, expiresAt: true });
    expect(findOptions.order).toEqual({ createdAt: 'DESC' });
    expect(result).toHaveLength(1);
    expect(result[0]).toHaveProperty('id', sessionId);
    expect(result[0]).not.toHaveProperty('tokenHash');
  });

  it('revokes only the requested session family owned by the user', async () => {
    const { service, repository, update } = makeService();
    await service.revokeSession(userId, sessionId);

    expect(repository.findOne).toHaveBeenCalledTimes(1);
    const [findOptions] = repository.findOne.mock.calls[0] as any[];
    expect(findOptions.where.id).toBe(sessionId);
    expect(findOptions.where.userId).toBe(userId);
    expect(findOptions.where.usedAt._type).toBe('isNull');
    expect(findOptions.where.revokedAt._type).toBe('isNull');
    expect(findOptions.where.expiresAt._type).toBe('moreThan');
    expect(findOptions.select).toEqual({ id: true, familyId: true });
    expect(update.where).toHaveBeenCalledWith(
      '"userId" = :userId AND "familyId" = :familyId AND "revokedAt" IS NULL',
      { userId, familyId: '33333333-3333-4333-8333-333333333333' },
    );
    expect(update.execute).toHaveBeenCalled();
  });

  it('does not revoke a session belonging to another user', async () => {
    const { service, repository, update } = makeService();
    repository.findOne.mockResolvedValue(null);

    await expect(service.revokeSession(userId, sessionId)).rejects.toBeInstanceOf(NotFoundException);
    expect(update.execute).not.toHaveBeenCalled();
  });
});
