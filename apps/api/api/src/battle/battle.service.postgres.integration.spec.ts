import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';
import { randomUUID } from 'crypto';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import { BattleService, BattleQuestionResult } from './battle.service';
import { BattleMatch } from './entities/battle-match.entity';
import { BattleQuestion } from './entities/battle-question.entity';
import { User } from '../users/entities/user.entity';
import { ZcTransaction } from '../users/entities/zc-transaction.entity';
import { DailyTaskProgress } from '../users/entities/daily-task-progress.entity';
import { DailyTasksService } from '../users/daily-tasks.service';
import { AiService } from '../ai/ai.service';

const databaseUrl = process.env.TEST_DATABASE_URL;
const postgresDescribe = databaseUrl ? describe : describe.skip;

postgresDescribe('BattleService — PostgreSQL multi-connection integration', () => {
  let admin: DataSource;
  let firstDataSource: DataSource;
  let secondDataSource: DataSource;
  let firstService: BattleService;
  let secondService: BattleService;
  let schema: string;
  let playerOneId: string;
  let playerTwoId: string;
  let matchId: string;

  const entities = [
    BattleMatch,
    BattleQuestion,
    User,
    ZcTransaction,
    DailyTaskProgress,
  ];

  function createService(dataSource: DataSource): BattleService {
    return new BattleService(
      { get: () => undefined } as unknown as ConfigService,
      {} as AiService,
      new DailyTasksService(dataSource),
      dataSource.getRepository(BattleMatch),
      dataSource.getRepository(BattleQuestion),
      dataSource.getRepository(User),
    );
  }

  function createResults(): BattleQuestionResult[] {
    return Array.from({ length: 10 }, (_, index) => ({
      questionId: `integration-question-${index}`,
      questionIndex: index,
      correctAnswer: 1,
      answers: {
        [playerOneId]: index < 8 ? 1 : 0,
        [playerTwoId]: index < 2 ? 1 : 0,
      },
      points: {
        [playerOneId]: index < 8 ? 100 : 0,
        [playerTwoId]: index < 2 ? 100 : 0,
      },
      explanation: 'PostgreSQL integration test',
    }));
  }

  beforeAll(async () => {
    if (!databaseUrl) return;

    schema = `zukkolab_battle_it_${randomUUID().replace(/-/g, '')}`;
    admin = new DataSource({
      type: 'postgres',
      url: databaseUrl,
      entities: [],
      synchronize: false,
    });
    await admin.initialize();
    await admin.query(`CREATE SCHEMA "${schema}"`);

    firstDataSource = new DataSource({
      type: 'postgres',
      url: databaseUrl,
      schema,
      entities,
      synchronize: true,
      logging: false,
      extra: { options: `-c search_path=${schema}` },
    });
    await firstDataSource.initialize();

    secondDataSource = new DataSource({
      type: 'postgres',
      url: databaseUrl,
      schema,
      entities,
      synchronize: false,
      logging: false,
      extra: { options: `-c search_path=${schema}` },
    });
    await secondDataSource.initialize();

    playerOneId = randomUUID();
    playerTwoId = randomUUID();

    await firstDataSource.getRepository(User).save([
      firstDataSource.getRepository(User).create({
        id: playerOneId,
        displayName: 'Integration Player One',
        username: `it_one_${playerOneId.slice(0, 8)}`,
        passwordHash: 'integration-test-hash',
        rankPoints: 100,
        zcBalance: 0,
      }),
      firstDataSource.getRepository(User).create({
        id: playerTwoId,
        displayName: 'Integration Player Two',
        username: `it_two_${playerTwoId.slice(0, 8)}`,
        passwordHash: 'integration-test-hash',
        rankPoints: 100,
        zcBalance: 0,
      }),
    ]);

    const match = await firstDataSource.getRepository(BattleMatch).save(
      firstDataSource.getRepository(BattleMatch).create({
        roomCode: randomUUID().replace(/-/g, '').slice(0, 12).toUpperCase(),
        mode: 'ranked',
        status: 'active',
        playerOneId,
        playerTwoId,
        winnerId: null,
        questionResults: [],
        rankChanges: {},
        scores: {},
        startedAt: new Date(),
        finishedAt: null,
      }),
    );
    matchId = match.id;

    firstService = createService(firstDataSource);
    secondService = createService(secondDataSource);
  }, 30000);

  afterAll(async () => {
    if (firstService) await firstService.onModuleDestroy();
    if (secondService) await secondService.onModuleDestroy();
    if (firstDataSource?.isInitialized) await firstDataSource.destroy();
    if (secondDataSource?.isInitialized) await secondDataSource.destroy();
    if (admin?.isInitialized) {
      if (schema) await admin.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
      await admin.destroy();
    }
  }, 30000);

  it('serializes two API connections and applies RP, ZC and daily progress exactly once', async () => {
    const scores = {
      [playerOneId]: 800,
      [playerTwoId]: 200,
    };
    const results = createResults();

    const [firstResult, secondResult] = await Promise.all([
      firstService.finishMatch(matchId, scores, results),
      secondService.finishMatch(matchId, scores, results),
    ]);

    const match = await firstDataSource.getRepository(BattleMatch).findOneByOrFail({
      id: matchId,
    });
    const users = await firstDataSource.getRepository(User).findBy([
      { id: playerOneId },
      { id: playerTwoId },
    ]);
    const walletEntries = await firstDataSource.getRepository(ZcTransaction).find({
      where: [{ userId: playerOneId }, { userId: playerTwoId }],
    });
    const taskRows = await firstDataSource.getRepository(DailyTaskProgress).find({
      where: [{ userId: playerOneId }, { userId: playerTwoId }],
    });

    expect(match.status).toBe('finished');
    expect(match.winnerId).toBe(playerOneId);
    expect(users.find((user) => user.id === playerOneId)?.rankPoints).toBe(127);
    expect(users.find((user) => user.id === playerTwoId)?.rankPoints).toBe(85);
    expect(users.find((user) => user.id === playerOneId)?.zcBalance).toBe(20);
    expect(users.find((user) => user.id === playerTwoId)?.zcBalance).toBe(5);
    expect(walletEntries).toHaveLength(2);
    expect(walletEntries.map((entry) => entry.idempotencyKey).sort((left, right) => left.localeCompare(right))).toEqual([
      `battle:${matchId}:${playerOneId}`,
      `battle:${matchId}:${playerTwoId}`,
    ].sort((left, right) => left.localeCompare(right)));

    const progress = (userId: string, taskId: string) =>
      taskRows.find((row) => row.userId === userId && row.taskId === taskId)?.progress ?? 0;
    expect(progress(playerOneId, 'ranked_battle_1')).toBe(1);
    expect(progress(playerOneId, 'ranked_battle_3')).toBe(1);
    expect(progress(playerOneId, 'ranked_win_1')).toBe(1);
    expect(progress(playerTwoId, 'ranked_battle_1')).toBe(1);
    expect(progress(playerTwoId, 'ranked_battle_3')).toBe(1);
    expect(progress(playerTwoId, 'ranked_win_1')).toBe(0);

    expect(firstResult.rankChanges).toEqual(secondResult.rankChanges);
    expect(firstResult.zcChanges).toEqual(secondResult.zcChanges);
  }, 30000);
});
