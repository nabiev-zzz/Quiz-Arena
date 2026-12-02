import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { BattleGateway } from './battle.gateway';

describe('BattleGateway private Friends Battle rooms', () => {
  const battleService = { createMatch: jest.fn(), prepareQuestions: jest.fn(), markMatchStarted: jest.fn(), cancelMatch: jest.fn().mockResolvedValue(undefined) };
  const featureUsageService = { consume: jest.fn(), refund: jest.fn() };
  const privateRooms = new Map<string, { roomCode: string; hostUserId: string; hostSocketId: string; expiresAt: number }>();
  const battleStateStore = {
    isReady: jest.fn(() => false),
    listActive: jest.fn().mockResolvedValue([]),
    save: jest.fn().mockResolvedValue(undefined),
    remove: jest.fn().mockResolvedValue(undefined),
    get: jest.fn().mockResolvedValue(null),
    createPrivateRoom: jest.fn(async (room: { roomCode: string; hostUserId: string; hostSocketId: string; expiresAt: number }) => {
      if ([...privateRooms.values()].some((item) => item.hostUserId === room.hostUserId)) return false;
      privateRooms.set(room.roomCode, room);
      return true;
    }),
    getPrivateRoom: jest.fn(async (roomCode: string) => privateRooms.get(roomCode) || null),
    findPrivateRoomForHost: jest.fn(async (userId: string) => [...privateRooms.values()].find((room) => room.hostUserId === userId) || null),
    claimPrivateRoom: jest.fn(async (roomCode: string, hostUserId?: string, hostSocketId?: string) => {
      const room = privateRooms.get(roomCode);
      if (!room || (hostUserId && room.hostUserId !== hostUserId) || (hostSocketId && room.hostSocketId !== hostSocketId)) return null;
      privateRooms.delete(roomCode);
      return room;
    }),
    incrementPrivateJoinAttempts: jest.fn().mockResolvedValue(1),
    recordAnswer: jest.fn(),
    claimQuestionResolution: jest.fn(),
    markPlayerReady: jest.fn(),
    claimAdvance: jest.fn(),
    claimFinish: jest.fn(),
    claimCancel: jest.fn(async (): Promise<any> => null),
    withMatchLock: jest.fn(),
  };
  const gateway = new BattleGateway(
    {} as never,
    battleService as never,
    {} as never,
    featureUsageService as never,
    battleStateStore as never,
  );

  const makeSocket = (userId: string, id: string) => ({
    id,
    data: { userId, username: userId },
    emit: jest.fn(),
    join: jest.fn().mockResolvedValue(undefined),
  });

  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
    privateRooms.clear();
    battleService.prepareQuestions.mockResolvedValue(Array.from({ length: 10 }, (_, index) => ({ id: `q-${index}`, question: `Savol ${index}`, options: ['A', 'B', 'C', 'D'] })));
    battleService.markMatchStarted.mockResolvedValue(undefined);
    battleService.createMatch.mockResolvedValue({ id: 'match-private-1', roomCode: 'PRIVATE123' });
    featureUsageService.consume.mockResolvedValue({
      allowed: true, featureKey: 'privateBattle', tier: 'free',
      period: 'daily', limit: 3, used: 1, remaining: 2,
    });
  });

  afterEach(() => {
    jest.clearAllTimers();
    jest.useRealTimers();
  });

  it('creates a twelve-character private room and consumes the host daily quota', async () => {
    const host = makeSocket('host-1', 'socket-host');
    await gateway.createPrivateRoom(host as never);

    const created = host.emit.mock.calls.find(([event]) => event === 'battle:private:created')?.[1] as { roomCode: string; maxPlayers: number };
    expect(created.roomCode).toMatch(/^[A-F0-9]{12}$/);
    expect(created.maxPlayers).toBe(2);
    expect(featureUsageService.consume).toHaveBeenCalledWith('host-1', 'privateBattle');

    await gateway.cancelPrivateRoom(host as never, { roomCode: created.roomCode });
    expect(featureUsageService.refund).toHaveBeenCalledWith('host-1', 'privateBattle');
  });

  it('does not create a room when the daily quota is exhausted', async () => {
    featureUsageService.consume.mockResolvedValue({
      allowed: false, featureKey: 'privateBattle', tier: 'free',
      period: 'daily', limit: 3, used: 3, remaining: 0,
    });
    const host = makeSocket('host-2', 'socket-host-2');

    await gateway.createPrivateRoom(host as never);

    expect(host.emit).toHaveBeenCalledWith('battle:error', expect.objectContaining({
      message: expect.stringContaining('limiti'),
    }));
    expect(host.emit).not.toHaveBeenCalledWith('battle:private:created', expect.anything());
  });

  it('prevents the room owner from joining their own invite code', async () => {
    const host = makeSocket('host-3', 'socket-host-3');
    await gateway.createPrivateRoom(host as never);
    const created = host.emit.mock.calls.find(([event]) => event === 'battle:private:created')?.[1] as { roomCode: string };

    await gateway.joinPrivateRoom(host as never, { roomCode: created.roomCode });

    expect(host.emit).toHaveBeenCalledWith('battle:error', expect.objectContaining({
      message: expect.stringContaining('O‘z xonangiz'),
    }));
    await gateway.cancelPrivateRoom(host as never, { roomCode: created.roomCode });
  });

  it('finds a private-room host connected to another API replica via the Redis Socket.IO adapter', async () => {
    const host = makeSocket('host-cross-node', 'socket-host-cross-node');
    await gateway.createPrivateRoom(host as never);
    const created = host.emit.mock.calls.find(([event]) => event === 'battle:private:created')?.[1] as { roomCode: string };

    const remoteHost = makeSocket('host-cross-node', 'socket-host-cross-node');
    const fetchSockets = jest.fn().mockResolvedValue([remoteHost]);
    const roomEmit = jest.fn();
    gateway.server = {
      in: jest.fn().mockReturnValue({ fetchSockets }),
      to: jest.fn().mockReturnValue({ emit: roomEmit }),
    } as never;

    const guest = makeSocket('guest-cross-node', 'socket-guest-cross-node');
    await gateway.joinPrivateRoom(guest as never, { roomCode: created.roomCode });

    expect(gateway.server.in).toHaveBeenCalledWith('socket-host-cross-node');
    expect(fetchSockets).toHaveBeenCalled();
    expect(battleService.createMatch).toHaveBeenCalledWith('host-cross-node', 'guest-cross-node', 'private');
    expect(remoteHost.emit).toHaveBeenCalledWith('battle:matched', expect.objectContaining({ mode: 'private' }));
    expect(guest.emit).toHaveBeenCalledWith('battle:matched', expect.objectContaining({ mode: 'private' }));
    expect(battleStateStore.claimPrivateRoom).toHaveBeenCalledWith(created.roomCode, 'host-cross-node', 'socket-host-cross-node');
  });

  it('immediately cancels a cross-replica match when a participant disconnects', async () => {
    const snapshot = {
      version: 1 as const,
      matchId: 'cross-node-disconnect',
      room: 'battle:ROOM123',
      roomCode: 'ROOM123',
      mode: 'casual',
      playerIds: ['remote-player', 'other-player'],
      usernames: { 'remote-player': 'remote-player', 'other-player': 'other-player' },
      socketIds: { 'remote-player': 'socket-remote-player', 'other-player': 'socket-other-player' },
      questions: [],
      scores: { 'remote-player': 0, 'other-player': 0 },
      questionIndex: 0,
      answers: {},
      results: [],
      deadline: Date.now() + 20_000,
      resolving: false,
      questionResolved: false,
      finishing: false,
      finishAttempts: 0,
      readyPlayers: [],
      disconnectedAt: {},
      updatedAt: Date.now(),
    };
    battleStateStore.isReady.mockReturnValue(true);
    battleStateStore.listActive.mockResolvedValue([snapshot]);
    battleStateStore.get.mockResolvedValue(snapshot);
    battleStateStore.claimCancel.mockResolvedValue({ ...snapshot, cancelled: true, finishing: true });

    const disconnectedSocket = makeSocket('remote-player', 'socket-remote-player');
    await gateway.handleDisconnect(disconnectedSocket as never);

    expect(battleStateStore.listActive).toHaveBeenCalled();
    expect(battleStateStore.get).toHaveBeenCalledWith('cross-node-disconnect');
    expect(battleStateStore.claimCancel).toHaveBeenCalledWith('cross-node-disconnect');
    expect(battleService.cancelMatch).toHaveBeenCalledWith('cross-node-disconnect');
    expect(battleStateStore.remove).toHaveBeenCalledWith('cross-node-disconnect');
  });

  it('rejects malformed invite codes without touching the database', async () => {
    const guest = makeSocket('guest-1', 'socket-guest');
    await gateway.joinPrivateRoom(guest as never, { roomCode: 'BAD-CODE' });

    expect(guest.emit).toHaveBeenCalledWith('battle:error', expect.objectContaining({
      message: '12 belgili xona kodi noto‘g‘ri.',
    }));
    expect(battleService.createMatch).not.toHaveBeenCalled();
  });
});
