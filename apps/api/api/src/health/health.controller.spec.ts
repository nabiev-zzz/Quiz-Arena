import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import { BattleStateStore } from '../battle/battle-state.store';
import { HealthController } from './health.controller';

describe('HealthController', () => {
  const queryMock = jest.fn();
  let databaseInitialized = true;
  let battleRedisReady = true;
  let battleRedisRequired = true;
  const dataSource = {
    get isInitialized() {
      return databaseInitialized;
    },
    query: queryMock,
  } as unknown as DataSource;
  const battleStateStore = {
    isReady: jest.fn(() => battleRedisReady),
  } as unknown as BattleStateStore;
  const config = {
    get: (key: string) =>
      key === 'BATTLE_SHARED_STATE_REQUIRED'
        ? String(battleRedisRequired)
        : undefined,
  } as unknown as ConfigService;
  let controller: HealthController;

  beforeEach(() => {
    jest.clearAllMocks();
    databaseInitialized = true;
    battleRedisReady = true;
    battleRedisRequired = true;
    controller = new HealthController(dataSource, battleStateStore, config);
  });

  it('reports liveness without checking dependencies', () => {
    expect(controller.getLiveness()).toEqual({ status: 'ok' });
    expect(queryMock).not.toHaveBeenCalled();
    expect(battleStateStore.isReady).not.toHaveBeenCalled();
  });

  it('reports readiness when PostgreSQL and required Battle Redis respond', async () => {
    queryMock.mockResolvedValue([{ '?column?': 1 }]);

    await expect(controller.getReadiness()).resolves.toEqual({
      status: 'ok',
      checks: { database: 'ok', battleRedis: 'ok' },
    });
  });

  it('returns service unavailable when PostgreSQL is unavailable', async () => {
    queryMock.mockRejectedValue(new Error('connection failed'));

    await expect(controller.getReadiness()).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });

  it('returns service unavailable before the database initializes', async () => {
    databaseInitialized = false;

    await expect(controller.getReadiness()).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });

  it('returns service unavailable when required Battle Redis is unavailable', async () => {
    queryMock.mockResolvedValue([{ '?column?': 1 }]);
    battleRedisReady = false;

    await expect(controller.getReadiness()).rejects.toMatchObject({
      status: 503,
      response: {
        checks: { database: 'ok', battleRedis: 'unavailable' },
      },
    });
  });

  it('keeps readiness healthy when Battle Redis is explicitly optional', async () => {
    queryMock.mockResolvedValue([{ '?column?': 1 }]);
    battleRedisReady = false;
    battleRedisRequired = false;

    await expect(controller.getReadiness()).resolves.toEqual({
      status: 'ok',
      checks: { database: 'ok', battleRedis: 'not_required' },
    });
  });
});
