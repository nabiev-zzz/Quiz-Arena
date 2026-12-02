import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import { BattleStateStore } from '../battle/battle-state.store';

@Controller('health')
export class HealthController {
  constructor(
    private readonly dataSource: DataSource,
    private readonly battleStateStore: BattleStateStore,
    private readonly config: ConfigService,
  ) {}

  @Get('live')
  getLiveness() {
    return { status: 'ok' as const };
  }

  @Get('ready')
  async getReadiness() {
    try {
      if (!this.dataSource.isInitialized) {
        throw new Error('Database connection is not initialized');
      }

      await this.dataSource.query('SELECT 1');
    } catch {
      throw new ServiceUnavailableException({
        status: 'error',
        checks: { database: 'unavailable' },
      });
    }

    const battleRedisRequired =
      this.config.get<string>('BATTLE_SHARED_STATE_REQUIRED') === 'true';
    const battleRedisReady = this.battleStateStore.isReady();

    if (battleRedisRequired && !battleRedisReady) {
      throw new ServiceUnavailableException({
        status: 'error',
        checks: { database: 'ok', battleRedis: 'unavailable' },
      });
    }

    return {
      status: 'ok' as const,
      checks: {
        database: 'ok' as const,
        battleRedis: battleRedisReady ? ('ok' as const) : ('not_required' as const),
      },
    };
  }
}
