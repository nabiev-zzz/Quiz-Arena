import { afterEach, describe, expect, it, jest } from '@jest/globals';
import { BattleService, BattleQuestionResult } from './battle.service';
import { BattleMatch } from './entities/battle-match.entity';
import { User } from '../users/entities/user.entity';
import { ZcTransaction } from '../users/entities/zc-transaction.entity';

describe('BattleService — Rank tizimi', () => {
  let service: BattleService;
  let secondService: BattleService;
  let sharedMatchRepository: any;
  let sharedConfigService: any;
  let sharedDailyTasksService: any;
  let match: any;
  let users: Map<string, any>;
  let manager: any;
  let zcEntries: any[];
  let questionRepository: any;

  const playerOneId = 'user-1';
  const playerTwoId = 'user-2';

  function createResults(
    playerOneCorrect: number,
    playerTwoCorrect: number,
    total = 10,
  ): BattleQuestionResult[] {
    return Array.from({ length: total }, (_, index) => ({
      questionId: `question-${index}`,
      questionIndex: index,
      correctAnswer: 1,
      answers: {
        [playerOneId]: index < playerOneCorrect ? 1 : 0,
        [playerTwoId]: index < playerTwoCorrect ? 1 : 0,
      },
      points: {
        [playerOneId]: index < playerOneCorrect ? 100 : 0,
        [playerTwoId]: index < playerTwoCorrect ? 100 : 0,
      },
      explanation: 'Test explanation',
    }));
  }

  function setup(
    mode: 'ranked' | 'casual' = 'ranked',
    playerOneRank = 100,
    playerTwoRank = 100,
  ) {
    match = {
      id: 'match-1',
      playerOneId,
      playerTwoId,
      mode,
      status: 'active',
      questionResults: [],
      rankChanges: {},
      scores: {},
      winnerId: null,
      finishedAt: null,
    };

    zcEntries = [];
    users = new Map([
      [
        playerOneId,
        {
          id: playerOneId,
          rankPoints: playerOneRank,
        },
      ],
      [
        playerTwoId,
        {
          id: playerTwoId,
          rankPoints: playerTwoRank,
        },
      ],
    ]);

    const matchRepo: any = {
      findOne: jest.fn(async () => match),
      save: jest.fn(async (entity: any) => entity),
    };

    const userRepo: any = {
      findOne: jest.fn(async (options: any) => {
        return users.get(options?.where?.id) ?? null;
      }),
      save: jest.fn(async (entity: any) => {
        users.set(entity.id, entity);
        return entity;
      }),
    };

    const zcRepo: any = {
      create: jest.fn((input: any) => ({ id: `zc-${zcEntries.length + 1}`, ...input })),
      save: jest.fn(async (entry: any) => {
        zcEntries.push(entry);
        return entry;
      }),
      find: jest.fn(async () => zcEntries),
    };

    let transactionTail = Promise.resolve();
    manager = {
      getRepository: jest.fn((entity: any) => {
        if (entity === BattleMatch) return matchRepo;
        if (entity === User) return userRepo;
        if (entity === ZcTransaction) return zcRepo;
        throw new Error('Unknown repository');
      }),
    };

    sharedMatchRepository = {
      findOne: jest.fn(async () => match),
      manager: {
        transaction: jest.fn(async (callback: any) => {
          const previous = transactionTail;
          let release!: () => void;
          transactionTail = new Promise<void>((resolve) => { release = resolve; });
          await previous;
          try { return await callback(manager); } finally { release(); }
        }),
      },
    };

    sharedConfigService = { get: jest.fn(() => undefined) };

    const aiService: any = {};

    questionRepository = { find: jest.fn(async () => []) };
    const userRepository: any = {};

    sharedDailyTasksService = { recordRankedBattle: jest.fn(async () => undefined) };

    service = new BattleService(
      sharedConfigService,
      aiService,
      sharedDailyTasksService,
      sharedMatchRepository,
      questionRepository,
      userRepository,
    );
  }

  afterEach(async () => {
    if (service) await service.onModuleDestroy();
    if (secondService) await secondService.onModuleDestroy();
  });

  it('Ranked g‘alabada RP to‘g‘ri hisoblanadi', async () => {
    setup('ranked', 100, 100);

    const results = createResults(8, 2);

    const response = await service.finishMatch(
      match.id,
      {
        [playerOneId]: 800,
        [playerTwoId]: 200,
      },
      results,
    );

    const change = response.rankChanges[playerOneId];

    // Base 18 + performance 6 + relative 3 = 27
    expect(change.delta).toBe(27);
    expect(change.previousPoints).toBe(100);
    expect(change.rankPoints).toBe(127);
    expect(change.rankTier).toBe('Bronze');

    expect(users.get(playerOneId).rankPoints).toBe(127);
    expect(users.get(playerOneId).zcBalance).toBe(20);
    expect(users.get(playerTwoId).zcBalance).toBe(5);
    expect(response.zcChanges[playerOneId].amount).toBe(20);
    expect(response.zcChanges[playerTwoId].amount).toBe(5);
    expect(zcEntries).toHaveLength(2);
  });

  it('Durangda RP beriladi', async () => {
    setup('ranked', 100, 100);

    const results = createResults(5, 5);

    const response = await service.finishMatch(
      match.id,
      {
        [playerOneId]: 500,
        [playerTwoId]: 500,
      },
      results,
    );

    const change = response.rankChanges[playerOneId];

    // Base 8 + performance 0 + relative 0 = 8
    expect(change.delta).toBe(8);
    expect(change.rankPoints).toBe(108);
  });

  it('Mag‘lubiyatda RP kamayadi, ammo 0 dan pastga tushmaydi', async () => {
    setup('ranked', 5, 100);

    const results = createResults(2, 8);

    const response = await service.finishMatch(
      match.id,
      {
        [playerOneId]: 200,
        [playerTwoId]: 800,
      },
      results,
    );

    const change = response.rankChanges[playerOneId];

    // Hisoblangan -19, lekin maksimal yo‘qotish -15.
    expect(change.delta).toBe(-5);
    expect(change.rankPoints).toBe(0);
    expect(users.get(playerOneId).rankPoints).toBe(0);
  });

  it('Ranked jang 10 ta savolsiz yakunlanmasligi kerak', async () => {
    setup('ranked');

    const results = createResults(8, 2, 9);

    await expect(
      service.finishMatch(
        match.id,
        {
          [playerOneId]: 800,
          [playerTwoId]: 200,
        },
        results,
      ),
    ).rejects.toThrow();

    expect(users.get(playerOneId).rankPoints).toBe(100);
    expect(match.status).toBe('active');
  });

  it('Casual rejimida RP berilmasligi kerak', async () => {
    setup('casual', 100, 100);

    const results = createResults(8, 2);

    const response = await service.finishMatch(
      match.id,
      {
        [playerOneId]: 800,
        [playerTwoId]: 200,
      },
      results,
    );

    expect(response.rankChanges).toEqual({});
    expect(users.get(playerOneId).rankPoints).toBe(100);
    expect(users.get(playerTwoId).rankPoints).toBe(100);
    expect(users.get(playerOneId).zcBalance ?? 0).toBe(0);
    expect(users.get(playerTwoId).zcBalance ?? 0).toBe(0);
    expect(zcEntries).toHaveLength(0);
  });

  it('Bir jangni takroran yakunlash RPni ikkinchi marta bermaydi', async () => {
    setup('ranked', 100, 100);

    const results = createResults(8, 2);

    const firstResponse = await service.finishMatch(
      match.id,
      {
        [playerOneId]: 800,
        [playerTwoId]: 200,
      },
      results,
    );

    expect(firstResponse.rankChanges[playerOneId].rankPoints).toBe(127);
    expect(users.get(playerOneId).rankPoints).toBe(127);

    const secondResponse = await service.finishMatch(
      match.id,
      {
        [playerOneId]: 800,
        [playerTwoId]: 200,
      },
      results,
    );

    expect(secondResponse.rankChanges).toEqual(firstResponse.rankChanges);
    expect(secondResponse.rankChanges[playerOneId].rankPoints).toBe(127);
    expect(secondResponse.rankChanges[playerTwoId].rankPoints).toBe(85);
    expect(users.get(playerOneId).rankPoints).toBe(127);
    expect(users.get(playerTwoId).rankPoints).toBe(85);
    expect(secondResponse.zcChanges[playerOneId].amount).toBe(20);
    expect(secondResponse.zcChanges[playerTwoId].amount).toBe(5);
    expect(zcEntries).toHaveLength(2);
  });
  it('ikki mustaqil API service bir vaqtda yakunlasa ham RP, ZC va daily task faqat bir marta beriladi', async () => {
    setup('ranked', 100, 100);
    secondService = new BattleService(
      sharedConfigService,
      {} as never,
      sharedDailyTasksService,
      sharedMatchRepository,
      questionRepository,
      {} as never,
    );
    const results = createResults(8, 2);
    const scores = { [playerOneId]: 800, [playerTwoId]: 200 };

    const [first, second] = await Promise.all([
      service.finishMatch(match.id, scores, results),
      secondService.finishMatch(match.id, scores, results),
    ]);

    expect(match.status).toBe('finished');
    expect(users.get(playerOneId).rankPoints).toBe(127);
    expect(users.get(playerTwoId).rankPoints).toBe(85);
    expect(users.get(playerOneId).zcBalance).toBe(20);
    expect(users.get(playerTwoId).zcBalance).toBe(5);
    expect(zcEntries).toHaveLength(2);
    expect(sharedDailyTasksService.recordRankedBattle).toHaveBeenCalledTimes(2);
    expect(first.rankChanges).toEqual(second.rankChanges);
    expect(first.zcChanges).toEqual(second.zcChanges);
  });

  it('bekor qilingan matchni tranzaksiyada bekor holatida qoldiradi va hisoblarni tozalaydi', async () => {
    setup('ranked');
    match.scores = { [playerOneId]: 500, [playerTwoId]: 300 };
    match.winnerId = playerOneId;

    await service.cancelMatch(match.id);

    expect(match.status).toBe('cancelled');
    expect(match.winnerId).toBeNull();
    expect(match.scores).toEqual({});
    expect(match.questionResults).toEqual([]);
    expect(match.rankChanges).toEqual({});
    expect(users.get(playerOneId).rankPoints).toBe(100);
    expect(zcEntries).toHaveLength(0);
  });

  it('Jang tafsilotlari faqat ishtirokchiga ochiladi va savol tahlilini qaytaradi', async () => {
    setup('ranked');
    match.status = 'finished';
    match.winnerId = playerOneId;
    match.roomCode = 'ARENA123';
    match.scores = { [playerOneId]: 800, [playerTwoId]: 200 };
    match.questionResults = [{
      questionId: 'question-1',
      questionIndex: 0,
      correctAnswer: 1,
      answers: { [playerOneId]: 1, [playerTwoId]: 0 },
      points: { [playerOneId]: 100, [playerTwoId]: 0 },
      explanation: 'To‘g‘ri javob izohi',
    }];
    match.rankChanges = {
      [playerOneId]: {
        userId: playerOneId,
        previousPoints: 100,
        rankPoints: 127,
        delta: 27,
        rankTier: 'Bronze',
      },
    };
    questionRepository.find.mockResolvedValue([{
      id: 'question-1',
      question: '2 + 2 nechiga teng?',
      options: ['3', '4', '5', '6'],
      correctAnswer: 1,
      explanation: 'Ikki va ikki yig‘indisi to‘rt.',
    }]);

    const detail = await service.getHistoryDetail(playerOneId, match.id);

    expect(detail.questions).toHaveLength(1);
    expect(detail.questions[0].question).toBe('2 + 2 nechiga teng?');
    expect(detail.questions[0].selectedAnswer).toBe(1);
    expect(detail.questions[0].isCorrect).toBe(true);
    expect(detail.rankChange?.delta).toBe(27);

    await expect(
      service.getHistoryDetail('not-a-player', match.id),
    ).rejects.toThrow();
  });

  it('Yakunlanmagan jang savollar tahlilini bermaydi', async () => {
    setup('ranked');

    await expect(
      service.getHistoryDetail(playerOneId, match.id),
    ).rejects.toThrow();
  });

});