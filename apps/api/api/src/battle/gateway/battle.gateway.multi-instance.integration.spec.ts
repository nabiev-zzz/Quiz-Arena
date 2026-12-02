import { jest } from '@jest/globals';
import { ConfigService } from '@nestjs/config';
import { INestApplicationContext } from '@nestjs/common';
import { createServer, type Server as HttpServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { RedisIoAdapter } from '../redis-io.adapter';
import { BattleStateStore } from '../battle-state.store';
import { BattleGateway } from './battle.gateway';

type TestWebSocket = {
  addEventListener(type: string, listener: (event: { data?: unknown; error?: unknown }) => void): void;
  send(data: string): void;
  close(): void;
};

type ClientEvent = { socketId: string; send(event: string, payload?: unknown): void; waitForEvent(event: string, predicate?: (payload: any) => boolean): Promise<any>; close(): void };

async function connectClient(port: number, userId: string): Promise<ClientEvent> {
  const WebSocketConstructor = (globalThis as unknown as { WebSocket: new (url: string) => TestWebSocket }).WebSocket;
  if (!WebSocketConstructor) throw new Error('Node.js WebSocket global is required.');
  const socket = new WebSocketConstructor(`ws://127.0.0.1:${port}/socket.io/?EIO=4&transport=websocket`);
  const queued = new Map<string, unknown[]>();
  const waiters = new Map<string, Array<(payload: unknown) => void>>();
  const waitForEvent = (name: string, predicate: (payload: any) => boolean = () => true): Promise<any> => {
    const values = queued.get(name) || [];
    const matchingIndex = values.findIndex((payload) => predicate(payload));
    if (matchingIndex >= 0) {
      const [matching] = values.splice(matchingIndex, 1);
      return Promise.resolve(matching);
    }
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        const listeners = waiters.get(name) || [];
        waiters.set(name, listeners.filter((listener) => listener !== onEvent));
        reject(new Error(`Timed out waiting for ${name}`));
      }, 8_000);
      const onEvent = (payload: unknown) => {
        if (!predicate(payload)) {
          waiters.set(name, [...(waiters.get(name) || []), onEvent]);
          return;
        }
        clearTimeout(timer);
        resolve(payload);
      };
      waiters.set(name, [...(waiters.get(name) || []), onEvent]);
    });
  };
  const socketId = await new Promise<string>((resolve, reject) => {
    socket.addEventListener('error', (event) => reject(event.error || new Error('WebSocket connection failed.')));
    socket.addEventListener('message', (event) => {
      const message = String(event.data ?? '');
      if (message === '2') {
        socket.send('3');
      } else if (message.startsWith('0')) {
        socket.send(`40/battle,${JSON.stringify({ token: userId })}`);
      } else if (message.startsWith('40/battle,')) {
        resolve((JSON.parse(message.slice('40/battle,'.length)) as { sid: string }).sid);
      } else if (message.startsWith('42/battle,')) {
        const [name, payload] = JSON.parse(message.slice('42/battle,'.length)) as [string, unknown];
        const listener = waiters.get(name)?.shift();
        if (listener) listener(payload);
        else queued.set(name, [...(queued.get(name) || []), payload]);
      }
    });
  });
  return {
    socketId,
    send: (event, payload) => socket.send(`42/battle,${JSON.stringify([event, payload ?? {}])}`),
    waitForEvent,
    close: () => socket.close(),
  };
}

describe('BattleGateway (two real API replicas with shared Redis)', () => {
  jest.setTimeout(45_000);
  const prefix = `battle-gateway-e2e:${randomUUID()}`;
  const config = {
    get: (key: string) => {
      const values: Record<string, string | undefined> = {
        VALKEY_HOST: process.env.VALKEY_HOST || '127.0.0.1',
        VALKEY_PORT: process.env.VALKEY_PORT || '6379',
        VALKEY_PASSWORD: process.env.VALKEY_PASSWORD,
        REDIS_URL: process.env.REDIS_URL,
        VALKEY_URL: process.env.VALKEY_URL,
        BATTLE_REDIS_PREFIX: prefix,
        BATTLE_SHARED_STATE_REQUIRED: 'true',
      };
      return values[key];
    },
  } as ConfigService;

  let storeA: BattleStateStore;
  let storeB: BattleStateStore;
  let adapterA: RedisIoAdapter;
  let adapterB: RedisIoAdapter;
  let ioA: ReturnType<RedisIoAdapter['createIOServer']>;
  let ioB: ReturnType<RedisIoAdapter['createIOServer']>;
  let httpA: HttpServer;
  let httpB: HttpServer;
  let host: ClientEvent;
  let guest: ClientEvent;
  let gatewayA: BattleGateway;
  let gatewayB: BattleGateway;
  let matchId = '';

  const users = new Map([
    ['host-e2e', { id: 'host-e2e', username: 'host-e2e', displayName: 'Host', status: 'active' }],
    ['guest-e2e', { id: 'guest-e2e', username: 'guest-e2e', displayName: 'Guest', status: 'active' }],
  ]);
  const userRepository = {
    findOne: async ({ where }: { where: { id: string } }) => users.get(where.id) || null,
    exists: async ({ where }: { where: { id: string } }) => users.has(where.id),
    find: async () => [...users.values()],
  };
  const battleService = {
    createMatch: jest.fn(async () => ({ id: `match-${randomUUID()}`, roomCode: 'E2E123456789', mode: 'private' })),
    prepareQuestions: jest.fn(async () => Array.from({ length: 10 }, (_, index) => ({
      id: `question-${index}`, question: `Question ${index + 1}`, options: ['A', 'B', 'C', 'D'],
      correctAnswer: 0, explanation: 'Integration explanation',
    }))),
    markMatchStarted: jest.fn(async () => undefined),
    saveProgress: jest.fn(async () => undefined),
    finishMatch: jest.fn(async () => ({ rankChanges: {}, zcChanges: {}, winnerId: 'host-e2e' })),
    cancelMatch: jest.fn(async () => undefined),
    leaveQueue: jest.fn(async () => undefined),
    joinQueue: jest.fn(async () => null),
  };
  const featureUsageService = {
    consume: jest.fn(async () => ({ allowed: true, featureKey: 'privateBattle', tier: 'free', period: 'daily', limit: 3, used: 1, remaining: 2 })),
    refund: jest.fn(async () => undefined),
  };
  const jwtService = { verifyAsync: async (token: string) => ({ sub: token }) };

  const bindGateway = (io: ReturnType<RedisIoAdapter['createIOServer']>, gateway: BattleGateway) => {
    const namespace = io.of('/battle');
    gateway.server = namespace;
    namespace.on('connection', (socket) => {
      void gateway.handleConnection(socket);
      socket.on('battle:private:create', () => void gateway.createPrivateRoom(socket));
      socket.on('battle:private:join', (payload) => void gateway.joinPrivateRoom(socket, payload));
      socket.on('battle:answer', (payload) => void gateway.submitAnswer(socket, payload));
      socket.on('battle:next:ready', (payload) => void gateway.markNextQuestionReady(socket, payload));
      socket.on('battle:reconnect', (payload) => void gateway.reconnectBattle(socket, payload));
      socket.on('disconnect', () => void gateway.handleDisconnect(socket));
    });
  };

  beforeAll(async () => {
    storeA = new BattleStateStore(config);
    storeB = new BattleStateStore(config);
    await Promise.all([storeA.onModuleInit(), storeB.onModuleInit()]);
    if (!storeA.isReady() || !storeB.isReady()) throw new Error('Redis is required for the two-replica Battle integration test.');

    gatewayA = new BattleGateway(jwtService as never, battleService as never, userRepository as never, featureUsageService as never, storeA);
    gatewayB = new BattleGateway(jwtService as never, battleService as never, userRepository as never, featureUsageService as never, storeB);
    await Promise.all([gatewayA.onModuleInit(), gatewayB.onModuleInit()]);

    adapterA = new RedisIoAdapter({} as INestApplicationContext);
    adapterB = new RedisIoAdapter({} as INestApplicationContext);
    await Promise.all([adapterA.connectToRedis(), adapterB.connectToRedis()]);
    httpA = createServer();
    httpB = createServer();
    ioA = adapterA.createIOServer(httpA as unknown as number, { transports: ['websocket'] });
    ioB = adapterB.createIOServer(httpB as unknown as number, { transports: ['websocket'] });
    bindGateway(ioA, gatewayA);
    bindGateway(ioB, gatewayB);
    await Promise.all([
      new Promise<void>((resolve, reject) => { httpA.once('error', reject); httpA.listen(0, '127.0.0.1', resolve); }),
      new Promise<void>((resolve, reject) => { httpB.once('error', reject); httpB.listen(0, '127.0.0.1', resolve); }),
    ]);
    const addressA = httpA.address();
    const addressB = httpB.address();
    if (!addressA || typeof addressA === 'string' || !addressB || typeof addressB === 'string') throw new Error('API test servers did not bind.');
    [host, guest] = await Promise.all([connectClient(addressA.port, 'host-e2e'), connectClient(addressB.port, 'guest-e2e')]);
    await Promise.all([host.waitForEvent('battle:connected'), guest.waitForEvent('battle:connected')]);
  });

  afterAll(async () => {
    host?.close();
    guest?.close();
    if (matchId) await storeA.remove(matchId).catch(() => undefined);
    await Promise.all([
      gatewayA?.onModuleDestroy(),
      gatewayB?.onModuleDestroy(),
      ...[ioA, ioB].filter(Boolean).map((io) => new Promise<void>((resolve) => io.close(() => resolve()))),
      adapterA?.closeRedisConnections(),
      adapterB?.closeRedisConnections(),
      storeA?.onModuleDestroy(),
      storeB?.onModuleDestroy(),
    ]);
  });

  it('runs a private Battle across two gateways, persists answers, advances, reconnects and finishes once', async () => {
    const createdPromise = host.waitForEvent('battle:private:created');
    host.send('battle:private:create');
    const created = await createdPromise;
    const matchedHost = host.waitForEvent('battle:matched');
    const matchedGuest = guest.waitForEvent('battle:matched');
    const startedHost = host.waitForEvent('battle:started');
    const startedGuest = guest.waitForEvent('battle:started');
    const firstQuestionHost = host.waitForEvent('battle:question');
    const firstQuestionGuest = guest.waitForEvent('battle:question');
    guest.send('battle:private:join', { roomCode: created.roomCode });

    const [hostMatch, guestMatch] = await Promise.all([matchedHost, matchedGuest]);
    expect(hostMatch.matchId).toBe(guestMatch.matchId);
    matchId = hostMatch.matchId;
    expect((await Promise.all([startedHost, startedGuest])).every((event) => event.matchId === matchId)).toBe(true);
    expect((await Promise.all([firstQuestionHost, firstQuestionGuest])).map((event) => event.questionIndex)).toEqual([0, 0]);

    // Each player's answer is handled by a different API process; the second answer resolves the shared question.
    for (let questionIndex = 0; questionIndex < 10; questionIndex += 1) {
      const acceptedHost = host.waitForEvent('battle:answer:accepted', (event) => event.questionIndex === questionIndex);
      const acceptedGuest = guest.waitForEvent('battle:answer:accepted', (event) => event.questionIndex === questionIndex);
      const resultHost = host.waitForEvent('battle:question:result', (event) => event.questionIndex === questionIndex);
      const resultGuest = guest.waitForEvent('battle:question:result', (event) => event.questionIndex === questionIndex);
      host.send('battle:answer', { matchId, questionIndex, answerIndex: 0 });
      guest.send('battle:answer', { matchId, questionIndex, answerIndex: 1 });
      await Promise.all([acceptedHost, acceptedGuest]);
      const results = await Promise.all([resultHost, resultGuest]);
      expect(results[0].questionIndex).toBe(questionIndex);
      expect(results[1].answers).toMatchObject({ 'host-e2e': 0, 'guest-e2e': 1 });

      if (questionIndex === 0) {
        // Disconnect the host and reconnect it through the other gateway while the next question is active.
        host.close();
        for (let attempt = 0; attempt < 30; attempt += 1) {
          const snapshot = await storeB.get(matchId);
          if (snapshot?.disconnectedAt['host-e2e']) break;
          await new Promise((resolve) => setTimeout(resolve, 50));
        }
        const address = httpB.address();
        if (!address || typeof address === 'string') throw new Error('API B listener is unavailable.');
        const reconnected = await connectClient(address.port, 'host-e2e');
        await reconnected.waitForEvent('battle:connected');
        const reconnectEvent = reconnected.waitForEvent('battle:reconnected');
        const reconnectQuestion = reconnected.waitForEvent('battle:question');
        reconnected.send('battle:reconnect', { matchId });
        await reconnectEvent;
        await reconnectQuestion;
        host = reconnected;
      }

      const readyHost = host.waitForEvent('battle:next:status', (event) => event.questionIndex === questionIndex && event.readyCount === 2);
      const readyGuest = guest.waitForEvent('battle:next:status', (event) => event.questionIndex === questionIndex && event.readyCount === 2);
      host.send('battle:next:ready', { matchId, questionIndex });
      guest.send('battle:next:ready', { matchId, questionIndex });
      await Promise.all([readyHost, readyGuest]);
      if (questionIndex < 9) {
        const nextHost = host.waitForEvent('battle:question');
        const nextGuest = guest.waitForEvent('battle:question');
        const state = await Promise.all([nextHost, nextGuest]);
        expect(state.map((item) => item.questionIndex)).toEqual([questionIndex + 1, questionIndex + 1]);
      }
    }

    const finishedHost = await host.waitForEvent('battle:finished');
    const finishedGuest = await guest.waitForEvent('battle:finished');
    expect(finishedHost.matchId).toBe(matchId);
    expect(finishedGuest.matchId).toBe(matchId);
    expect(battleService.finishMatch).toHaveBeenCalledTimes(1);
    for (let attempt = 0; attempt < 30; attempt += 1) {
      if (!(await storeA.get(matchId))) break;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    expect(await storeA.get(matchId)).toBeNull();
  });
});
