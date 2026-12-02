import { jest } from '@jest/globals';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import { BattleService } from './battle.service';

describe('BattleService Redis matchmaking queue (two API instances)', () => {
  jest.setTimeout(15_000);

  const queueKey = `battle:queue:integration:${randomUUID()}`;
  const config = {
    get: (key: string) => {
      const values: Record<string, string | undefined> = {
        REDIS_URL: process.env.REDIS_URL,
        VALKEY_URL: process.env.VALKEY_URL,
        VALKEY_HOST: process.env.VALKEY_HOST || '127.0.0.1',
        VALKEY_PORT: process.env.VALKEY_PORT || '6379',
        VALKEY_PASSWORD: process.env.VALKEY_PASSWORD,
      };
      return values[key];
    },
  } as ConfigService;

  let apiA: BattleService;
  let apiB: BattleService;

  beforeAll(async () => {
    apiA = new BattleService(config, {} as never, {} as never, {} as never, {} as never, {} as never);
    apiB = new BattleService(config, {} as never, {} as never, {} as never, {} as never, {} as never);
    await Promise.all([apiA.onModuleInit(), apiB.onModuleInit()]);
    if ((await apiA.getStatus()).valkey !== 'online' || (await apiB.getStatus()).valkey !== 'online') {
      throw new Error('Redis is required for the two-instance matchmaking integration test.');
    }
  });

  afterAll(async () => {
    await Promise.all([
      apiA?.leaveQueue(queueKey, 'queue-host', 'socket-host'),
      apiA?.leaveQueue(queueKey, 'queue-guest', 'socket-guest'),
      apiA?.leaveQueue(queueKey, 'queue-third', 'socket-third'),
      apiB?.leaveQueue(queueKey, 'queue-host', 'socket-host'),
      apiB?.leaveQueue(queueKey, 'queue-guest', 'socket-guest'),
    ]);
    await Promise.all([apiA?.onModuleDestroy(), apiB?.onModuleDestroy()]);
  });

  it('matches users queued on separate API instances through the shared Redis queue', async () => {
    const firstJoin = await apiA.joinQueue(queueKey, 'queue-host', 'socket-host');
    expect(firstJoin).toBeNull();

    const secondJoin = await apiB.joinQueue(queueKey, 'queue-guest', 'socket-guest');
    expect(secondJoin).toBe('queue-host:socket-host');

    const noStaleOpponent = await apiA.joinQueue(queueKey, 'queue-third', 'socket-third');
    expect(noStaleOpponent).toBeNull();
  });
});
