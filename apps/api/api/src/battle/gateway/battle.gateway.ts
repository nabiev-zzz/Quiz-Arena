
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { BadRequestException, Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { Namespace, Socket } from 'socket.io';
import { randomUUID } from 'node:crypto';
import { FeatureUsageService } from '../../subscriptions/feature-usage.service';
import { getAllowedCorsOrigins } from '../../cors.config';

import { User } from '../../users/entities/user.entity';
import {
  BattleQuestionResult,
  BattleService,
} from '../battle.service';
import { BattleQuestion } from '../entities/battle-question.entity';
import { BattleStateSnapshot, BattleStateStore, PrivateBattleRoomSnapshot } from '../battle-state.store';

interface QueueJoinPayload {
  mode?: 'casual' | 'ranked';
  categoryId?: string;
}

interface AnswerPayload {
  matchId?: string;
  questionIndex?: number;
  answerIndex?: number;
}

interface ReconnectPayload {
  matchId?: string;
}

interface NextReadyPayload {
  matchId?: string;
  questionIndex?: number;
}

interface PrivateBattleRoom {
  roomCode: string;
  hostUserId: string;
  hostSocketId: string;
  expiresAt: number;
  timer: ReturnType<typeof setTimeout>;
}

interface ActiveBattle {
  matchId: string;
  room: string;
  roomCode: string;
  mode: string;
  playerIds: string[];
  usernames: Record<string, string>;
  socketIds: Record<string, string>;
  questions: BattleQuestion[];
  scores: Record<string, number>;
  questionIndex: number;
  answers: Record<string, number | null>;
  results: BattleQuestionResult[];
  deadline: number;
  timer: ReturnType<typeof setTimeout> | null;
  timerQuestionIndex?: number;
  nextTimer: ReturnType<typeof setTimeout> | null;
  disconnectTimers: Map<string, ReturnType<typeof setTimeout>>;
  resolving: boolean;
  questionResolved: boolean;
  finishing?: boolean;
  cancelled?: boolean;
  finishAttempts?: number;
  readyPlayers: Set<string>;
  disconnectedAt: Record<string, number>;
}

@WebSocketGateway({
  namespace: '/battle',
  cors: {
    origin: getAllowedCorsOrigins(),
    credentials: true,
  },
})
export class BattleGateway
  implements OnGatewayConnection, OnGatewayDisconnect, OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(BattleGateway.name);
  private readonly activeBattles = new Map<string, ActiveBattle>();
  private readonly queuedSockets = new Map<string, string>();
  private readonly privateRooms = new Map<string, PrivateBattleRoom>();
  private readonly questionDuration = 20_000;
  private reconciliationTimer: ReturnType<typeof setInterval> | null = null;

  @WebSocketServer()
  server: Namespace;

  constructor(
    private readonly jwtService: JwtService,
    private readonly battleService: BattleService,
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
    private readonly featureUsageService: FeatureUsageService,
    private readonly battleStateStore: BattleStateStore,
  ) {}


  async onModuleInit(): Promise<void> {
    if (!this.battleStateStore.isReady()) return;

    const savedBattles = await this.battleStateStore.listActive();
    for (const snapshot of savedBattles) {
      let saved = snapshot;
      if (
        (saved.resolving || saved.finishing) &&
        Date.now() - saved.updatedAt >= 60_000
      ) {
        saved = (await this.battleStateStore.recoverStaleTransition(saved.matchId)) || saved;
      }

      const battle: ActiveBattle = {
        ...saved,
        socketIds: { ...saved.socketIds },
        timer: null,
        nextTimer: null,
        disconnectTimers: new Map<string, ReturnType<typeof setTimeout>>(),
        readyPlayers: new Set(saved.readyPlayers || []),
        disconnectedAt: { ...saved.disconnectedAt },
        resolving: saved.resolving,
        finishing: saved.finishing,
        cancelled: Boolean(saved.cancelled),
      };

      this.activeBattles.set(battle.matchId, battle);

      // Keep socket ownership from other live API replicas intact. A restarted
      // client replaces its socket through battle:reconnect; clearing every
      // socket ID here would disconnect players served by a different replica.
      const now = Date.now();
      const shouldAdvance =
        battle.questionResolved &&
        battle.readyPlayers.size === battle.playerIds.length;

      if (!battle.questionResolved && !battle.resolving) {
        const delay = Math.max(0, battle.deadline - now);
        battle.timerQuestionIndex = battle.questionIndex;
        battle.timer = setTimeout(() => {
          battle.timer = null;
          battle.timerQuestionIndex = undefined;
          void this.resolveQuestion(battle);
        }, delay);
      }

      if (shouldAdvance) await this.advanceIfReady(battle);
      this.logger.warn(`Battle Redisdan tiklandi: ${battle.roomCode}`);
    }

    // Every API node discovers matches created after it booted. Timers may be
    // scheduled on several nodes; Redis claims ensure only one node resolves.
    this.reconciliationTimer = setInterval(() => {
      void this.reconcileActiveBattles().catch((error) =>
        this.logger.error('Battle Redis reconciliation xatosi:', error),
      );
    }, 2_000);
  }

  async onModuleDestroy(): Promise<void> {
    if (this.reconciliationTimer) clearInterval(this.reconciliationTimer);
    this.reconciliationTimer = null;
    for (const battle of this.activeBattles.values()) this.clearBattleTimers(battle);
    for (const room of this.privateRooms.values()) clearTimeout(room.timer);
    this.privateRooms.clear();
  }

  private async reconcileActiveBattles(): Promise<void> {
    if (!this.battleStateStore.isReady()) return;
    const snapshots = await this.battleStateStore.listActive();
    const activeMatchIds = new Set(snapshots.map((snapshot) => snapshot.matchId));
    for (const [matchId, localBattle] of this.activeBattles) {
      if (!activeMatchIds.has(matchId)) {
        this.clearBattleTimers(localBattle);
        this.activeBattles.delete(matchId);
      }
    }
    const playerIds = [...new Set(snapshots.flatMap((snapshot) => snapshot.playerIds))];
    const activeUsers = playerIds.length
      ? await this.userRepository.find({ where: { id: In(playerIds), status: 'active' }, select: { id: true } })
      : [];
    const activeUserIds = new Set(activeUsers.map((user) => user.id));

    for (const snapshot of snapshots) {
      if (snapshot.cancelled) {
        const local = this.activeBattles.get(snapshot.matchId);
        try {
          await this.battleService.cancelMatch(snapshot.matchId);
          this.server?.to(snapshot.room).emit('battle:cancelled', {
            matchId: snapshot.matchId,
            reason: 'O‘yinchilardan biri server bilan aloqani yo‘qotdi. Battle bekor qilindi; natija va mukofotlar hisoblanmaydi.',
          });
          if (local) {
            this.clearBattleTimers(local);
            this.activeBattles.delete(snapshot.matchId);
          }
          await this.battleStateStore.remove(snapshot.matchId);
        } catch (error) {
          this.logger.error('Bekor qilingan Battle DBga yozilmadi:', error instanceof Error ? error.stack : String(error));
        }
        continue;
      }

      if (snapshot.playerIds.some((playerId) => !activeUserIds.has(playerId))) {
        const local = this.activeBattles.get(snapshot.matchId);
        if (local) this.clearBattleTimers(local);
        this.activeBattles.delete(snapshot.matchId);
        await this.battleStateStore.remove(snapshot.matchId).catch(() => undefined);
        this.server?.to(snapshot.room).emit('battle:cancelled', {
          matchId: snapshot.matchId,
          reason: 'Ishtirokchilardan birining akkaunti faol emas. Battle bekor qilindi.',
        });
        continue;
      }
      let saved = snapshot;
      if (
        (saved.resolving || saved.finishing) &&
        Date.now() - saved.updatedAt >= 60_000
      ) {
        saved = (await this.battleStateStore.recoverStaleTransition(saved.matchId)) || saved;
      }

      let battle = this.activeBattles.get(saved.matchId);
      if (!battle) {
        battle = this.fromSnapshot(saved);
        this.activeBattles.set(saved.matchId, battle);
      }

      if (
        (!battle.timer || battle.timerQuestionIndex !== saved.questionIndex) &&
        !saved.questionResolved &&
        !saved.resolving
      ) {
        if (battle.timer) clearTimeout(battle.timer);
        const delay = Math.max(0, saved.deadline - Date.now());
        battle.timerQuestionIndex = saved.questionIndex;
        battle.timer = setTimeout(() => {
          battle!.timer = null;
          battle!.timerQuestionIndex = undefined;
          void this.resolveQuestion(battle!);
        }, delay);
      } else if (
        saved.questionResolved &&
        saved.readyPlayers.length === saved.playerIds.length
      ) {
        void this.advanceIfReady(battle);
      }
    }
  }

  private toSnapshot(battle: ActiveBattle): BattleStateSnapshot {
    return {
      version: 1,
      matchId: battle.matchId,
      room: battle.room,
      roomCode: battle.roomCode,
      mode: battle.mode,
      playerIds: [...battle.playerIds],
      usernames: { ...battle.usernames },
      socketIds: { ...battle.socketIds },
      questions: battle.questions,
      scores: { ...battle.scores },
      questionIndex: battle.questionIndex,
      answers: { ...battle.answers },
      results: [...battle.results],
      deadline: battle.deadline,
      resolving: battle.resolving,
      questionResolved: battle.questionResolved,
      finishing: Boolean(battle.finishing),
      cancelled: Boolean(battle.cancelled),
      finishAttempts: battle.finishAttempts || 0,
      readyPlayers: [...battle.readyPlayers],
      disconnectedAt: { ...battle.disconnectedAt },
      updatedAt: Date.now(),
    };
  }

  private async persistBattle(battle: ActiveBattle): Promise<void> {
    await this.battleStateStore.save(this.toSnapshot(battle));
  }


  private fromSnapshot(saved: BattleStateSnapshot): ActiveBattle {
    return {
      ...saved,
      timer: null,
      nextTimer: null,
      disconnectTimers: new Map<string, ReturnType<typeof setTimeout>>(),
      readyPlayers: new Set(saved.readyPlayers || []),
      disconnectedAt: { ...saved.disconnectedAt },
      cancelled: Boolean(saved.cancelled),
    };
  }

  private applySnapshot(battle: ActiveBattle, saved: BattleStateSnapshot): void {
    battle.socketIds = { ...saved.socketIds };
    battle.questions = saved.questions;
    battle.scores = { ...saved.scores };
    battle.questionIndex = saved.questionIndex;
    battle.answers = { ...saved.answers };
    battle.results = [...saved.results];
    battle.deadline = saved.deadline;
    battle.resolving = saved.resolving;
    battle.questionResolved = saved.questionResolved;
    battle.finishing = saved.finishing;
    battle.cancelled = Boolean(saved.cancelled);
    battle.finishAttempts = saved.finishAttempts;
    battle.readyPlayers = new Set(saved.readyPlayers);
    battle.disconnectedAt = { ...saved.disconnectedAt };
  }

  private async getActiveBattle(matchId: string): Promise<ActiveBattle | undefined> {
    const saved = await this.battleStateStore.get(matchId);
    if (!saved) return undefined;

    const local = this.activeBattles.get(matchId);
    if (local) {
      this.applySnapshot(local, saved);
      return local;
    }

    const battle = this.fromSnapshot(saved);
    this.activeBattles.set(matchId, battle);
    return battle;
  }

  async handleConnection(client: Socket): Promise<void> {
    try {
      const authToken = client.handshake.auth?.token;
      const header = client.handshake.headers.authorization;

      let token =
        typeof authToken === 'string'
          ? authToken
          : typeof header === 'string'
            ? header
            : '';

      token = token.replace(/^Bearer\s+/i, '').trim();

      if (!token) {
        throw new Error('Token topilmadi');
      }

      const payload = await this.jwtService.verifyAsync<{
        sub: string;
      }>(token);

      if (!payload.sub) {
        throw new Error('Token foydalanuvchi ID sini bermadi');
      }

      const user = await this.userRepository.findOne({
        where: {
          id: payload.sub,
          status: 'active',
        },
        select: {
          id: true,
          displayName: true,
          username: true,
          status: true,
        },
      });

      if (!user) {
        throw new Error('Foydalanuvchi faol emas');
      }

      client.data.userId = user.id;
      client.data.username = user.username;

      // A socket authenticated before account deletion must not keep issuing
      // Battle commands with its old JWT. Re-check account status per packet.
      client.use((packet, next) => {
        void this.userRepository.exists({ where: { id: user.id, status: 'active' } })
          .then((active) => {
            if (active) return next();
            client.emit('battle:error', { message: 'Akkaunt faol emas. Battle ulanishi yakunlandi.' });
            client.disconnect(true);
            next(new Error('Akkaunt faol emas'));
          })
          .catch(() => {
            client.disconnect(true);
            next(new Error('Akkaunt holatini tekshirib bo‘lmadi'));
          });
      });

      client.emit('battle:connected', {
        connected: true,
        userId: user.id,
        username: user.username,
      });

      this.logger.log(`Battle socket ulandi: ${user.username}`);
    } catch (error) {
      this.logger.warn(
        `Battle autentifikatsiya xatosi: ${
          error instanceof Error ? error.message : 'Noma’lum xato'
        }`,
      );

      client.emit('battle:error', {
        message: 'Autentifikatsiya muvaffaqiyatsiz. Qayta kiring.',
      });

      client.disconnect(true);
    }
  }

  async handleDisconnect(client: Socket): Promise<void> {
    const userId = client.data.userId as string | undefined;

    if (!userId) {
      return;
    }

    await this.cleanupPrivateRoomsForSocket(client.id, userId);

    const queueKey = this.queuedSockets.get(client.id);

    if (queueKey) {
      await this.battleService
        .leaveQueue(queueKey, userId, client.id)
        .catch(() => undefined);

      this.queuedSockets.delete(client.id);
    }

    // A match may have been created by another API replica and not yet
    // reached this node's reconciliation loop. Resolve disconnect ownership
    // from Redis before relying on this process's in-memory map.
    let affectedBattles: ActiveBattle[] = [];
    if (this.battleStateStore.isReady()) {
      try {
        const snapshots = await this.battleStateStore.listActive();
        for (const snapshot of snapshots) {
          if (
            snapshot.playerIds.includes(userId) &&
            snapshot.socketIds[userId] === client.id
          ) {
            const battle = await this.getActiveBattle(snapshot.matchId);
            if (battle && battle.socketIds[userId] === client.id) {
              affectedBattles.push(battle);
            }
          }
        }
      } catch (error) {
        this.logger.error('Battle uzilish holatini Redisdan olish muvaffaqiyatsiz:', error);
        return;
      }
    } else {
      affectedBattles = [...this.activeBattles.values()].filter(
        (battle) =>
          battle.playerIds.includes(userId) &&
          battle.socketIds[userId] === client.id,
      );
    }

    for (const battle of affectedBattles) {
      delete battle.socketIds[userId];

      this.logger.warn(
        `${userId} Battle xonasidan uzildi: ${battle.roomCode}`,
      );

      try {
        const cancelled = this.battleStateStore.isReady()
          ? await this.battleStateStore.claimCancel(battle.matchId)
          : { ...this.toSnapshot(battle), cancelled: true, finishing: true };
        if (!cancelled) continue;

        this.applySnapshot(battle, cancelled);
        battle.cancelled = true;
        battle.finishing = true;
        const cancelledInDatabase = await this.battleService.cancelMatch(battle.matchId);

        if (cancelledInDatabase) {
          this.server?.to(battle.room).emit('battle:cancelled', {
            matchId: battle.matchId,
            reason: 'O‘yinchilardan biri server bilan aloqani yo‘qotdi. Battle bekor qilindi; natija va mukofotlar hisoblanmaydi.',
          });
        }

        this.clearBattleTimers(battle);
        this.activeBattles.delete(battle.matchId);
        if (this.battleStateStore.isReady()) await this.battleStateStore.remove(battle.matchId);
      } catch (error) {
        this.logger.error('Uzilgan Battle bekor qilinmadi:', error instanceof Error ? error.stack : String(error));
      }
    }
  }

  @SubscribeMessage('battle:private:create')
  async createPrivateRoom(@ConnectedSocket() client: Socket): Promise<void> {
    const userId = client.data.userId as string | undefined;
    if (!userId) {
      client.emit('battle:error', { message: 'Avval tizimga kiring.' });
      return;
    }
    if (this.queuedSockets.has(client.id)) {
      client.emit('battle:error', { message: 'Avval raqib qidirish navbatidan chiqing.' });
      return;
    }
    if ([...this.activeBattles.values()].some((battle) => battle.playerIds.includes(userId))) {
      client.emit('battle:error', { message: 'Avval joriy Battle ni yakunlang.' });
      return;
    }
    if (await this.battleStateStore.findPrivateRoomForHost(userId)) {
      client.emit('battle:error', { message: 'Sizda allaqachon faol taklif xonasi bor.' });
      return;
    }

    let quotaConsumed = false;
    try {
      const quota = await this.featureUsageService.consume(userId, 'privateBattle');
      if (!quota.allowed) {
        throw new BadRequestException('Do‘stlar Battle uchun kunlik tarif limiti tugagan.');
      }
      quotaConsumed = true;

      const roomCode = randomUUID().replace(/-/g, '').slice(0, 12).toUpperCase();
      const expiresAt = Date.now() + 10 * 60 * 1000;
      const room: PrivateBattleRoomSnapshot = {
        roomCode,
        hostUserId: userId,
        hostSocketId: client.id,
        expiresAt,
      };
      const created = await this.battleStateStore.createPrivateRoom(room, 600);
      if (!created) {
        throw new BadRequestException('Sizda allaqachon faol taklif xonasi bor.');
      }

      // Timer is only a local optimization; Redis TTL and atomic claim are authoritative.
      const timer = setTimeout(() => { void this.expirePrivateRoom(roomCode); }, 10 * 60 * 1000);
      this.privateRooms.set(roomCode, { ...room, timer });

      client.emit('battle:private:created', {
        roomCode,
        status: 'waiting',
        maxPlayers: 2,
        expiresInSeconds: 600,
        quota,
        message: 'Xona yaratildi. Kodni do‘stingizga yuboring.',
      });
    } catch (error) {
      if (quotaConsumed) {
        try { await this.featureUsageService.refund(userId, 'privateBattle'); } catch { /* Preserve the original room error. */ }
      }
      client.emit('battle:error', {
        message: error instanceof Error ? error.message : 'Xususiy Battle xonasi yaratilmadi.',
      });
    }
  }

  @SubscribeMessage('battle:private:join')
  async joinPrivateRoom(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload?: { roomCode?: string; code?: string },
  ): Promise<void> {
    const userId = client.data.userId as string | undefined;
    const roomCode = String(payload?.roomCode || payload?.code || '').trim().toUpperCase();
    if (!userId) {
      client.emit('battle:error', { message: 'Avval tizimga kiring.' });
      return;
    }

    const attempts = await this.battleStateStore.incrementPrivateJoinAttempts(userId, 60);
    if (attempts > 8) {
      client.emit('battle:error', { message: 'Xona kodini tekshirish limiti tugadi. Bir daqiqadan so‘ng qayta urinib ko‘ring.' });
      return;
    }

    if (!/^[A-F0-9]{12}$/.test(roomCode)) {
      client.emit('battle:error', { message: '12 belgili xona kodi noto‘g‘ri.' });
      return;
    }
    if (this.queuedSockets.has(client.id)) {
      client.emit('battle:error', { message: 'Avval raqib qidirish navbatidan chiqing.' });
      return;
    }
    const ownRoom = await this.battleStateStore.findPrivateRoomForHost(userId);
    if (ownRoom && ownRoom.roomCode !== roomCode) {
      client.emit('battle:error', { message: 'Avval o‘zingiz yaratgan taklif xonasini bekor qiling.' });
      return;
    }
    if ([...this.activeBattles.values()].some((battle) => battle.playerIds.includes(userId))) {
      client.emit('battle:error', { message: 'Avval joriy Battle ni yakunlang.' });
      return;
    }

    const privateRoom = await this.battleStateStore.getPrivateRoom(roomCode);
    if (!privateRoom || privateRoom.expiresAt <= Date.now()) {
      if (privateRoom) await this.expirePrivateRoom(roomCode);
      client.emit('battle:error', { message: 'Xona topilmadi yoki uning muddati tugagan.' });
      return;
    }
    if (privateRoom.hostUserId === userId) {
      client.emit('battle:error', { message: 'O‘z xonangizga raqib sifatida qo‘shila olmaysiz.' });
      return;
    }

    const hostSockets = await this.server.in(privateRoom.hostSocketId).fetchSockets();
    const hostSocket = hostSockets.find((socket) =>
      socket.data.userId === privateRoom.hostUserId &&
      socket.id === privateRoom.hostSocketId
    );
    if (!hostSocket) {
      const claimed = await this.battleStateStore.claimPrivateRoom(
        roomCode,
        privateRoom.hostUserId,
        privateRoom.hostSocketId,
      );
      if (claimed) {
        const local = this.privateRooms.get(roomCode);
        if (local) clearTimeout(local.timer);
        this.privateRooms.delete(roomCode);
        try { await this.featureUsageService.refund(privateRoom.hostUserId, 'privateBattle'); } catch { /* Preserve room cleanup. */ }
      }
      client.emit('battle:error', { message: 'Xona egasi serverga ulanmagan.' });
      return;
    }

    // Redis Lua claim ensures only one API replica can consume this invite.
    const claimedRoom = await this.battleStateStore.claimPrivateRoom(
      roomCode,
      privateRoom.hostUserId,
      privateRoom.hostSocketId,
    );
    if (!claimedRoom) {
      client.emit('battle:error', { message: 'Bu xona band qilingan yoki muddati tugagan.' });
      return;
    }
    const localTimer = this.privateRooms.get(roomCode);
    if (localTimer) clearTimeout(localTimer.timer);
    this.privateRooms.delete(roomCode);

    try {
      const match = await this.battleService.createMatch(claimedRoom.hostUserId, userId, 'private');
      const room = `battle:${match.roomCode}`;
      await Promise.all([hostSocket.join(room), client.join(room)]);

      const matchInfo = {
        matchId: match.id,
        roomCode: match.roomCode,
        mode: 'private',
        status: 'matched',
        players: [
          { id: claimedRoom.hostUserId, username: hostSocket.data.username },
          { id: userId, username: client.data.username },
        ],
        message: 'Do‘stingiz qo‘shildi. Battle boshlanmoqda.',
      };

      hostSocket.emit('battle:matched', matchInfo);
      client.emit('battle:matched', matchInfo);
      this.logger.log(`Xususiy Battle boshlandi: ${match.roomCode}`);

      const started = await this.startBattle(
        match.id,
        match.roomCode,
        'private',
        claimedRoom.hostUserId,
        userId,
        hostSocket,
        client,
        'general',
      );
      if (!started) {
        try { await this.featureUsageService.refund(claimedRoom.hostUserId, 'privateBattle'); } catch { /* Preserve the original match error. */ }
      }
    } catch (error) {
      try { await this.featureUsageService.refund(claimedRoom.hostUserId, 'privateBattle'); } catch { /* Preserve the original match error. */ }
      const message = error instanceof Error ? error.message : 'Xususiy Battle boshlanmadi.';
      hostSocket.emit('battle:error', { message });
      client.emit('battle:error', { message });
    }
  }

  @SubscribeMessage('battle:private:cancel')
  async cancelPrivateRoom(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload?: { roomCode?: string },
  ): Promise<void> {
    const userId = client.data.userId as string | undefined;
    const roomCode = String(payload?.roomCode || '').trim().toUpperCase();
    if (!userId) {
      client.emit('battle:error', { message: 'Xonani bekor qilish huquqi topilmadi.' });
      return;
    }
    const room = await this.battleStateStore.claimPrivateRoom(roomCode, userId, client.id);
    if (!room) {
      client.emit('battle:error', { message: 'Xonani bekor qilish huquqi topilmadi.' });
      return;
    }
    const local = this.privateRooms.get(roomCode);
    if (local) clearTimeout(local.timer);
    this.privateRooms.delete(roomCode);
    try { await this.featureUsageService.refund(userId, 'privateBattle'); } catch { /* Preserve the original room error. */ }
    client.emit('battle:private:cancelled', { roomCode });
  }

  private async expirePrivateRoom(roomCode: string): Promise<void> {
    try {
      const room = await this.battleStateStore.claimPrivateRoom(roomCode);
      if (!room) return;
      const local = this.privateRooms.get(roomCode);
      if (local) clearTimeout(local.timer);
      this.privateRooms.delete(roomCode);
      const hostSockets = await this.server.in(room.hostSocketId).fetchSockets().catch(() => []);
      hostSockets.find((socket) => socket.data.userId === room.hostUserId)
        ?.emit('battle:private:expired', { roomCode });
      try { await this.featureUsageService.refund(room.hostUserId, 'privateBattle'); } catch { /* Preserve room cleanup even if quota refund fails. */ }
    } catch (error) {
      this.logger.error('Private Battle xona muddati tugashini tozalashda xato:', error);
    }
  }

  private async cleanupPrivateRoomsForSocket(socketId: string, userId: string): Promise<void> {
    const room = await this.battleStateStore.findPrivateRoomForHost(userId);
    if (!room || room.hostSocketId !== socketId) return;
    const claimed = await this.battleStateStore.claimPrivateRoom(room.roomCode, userId, socketId);
    if (!claimed) return;
    const local = this.privateRooms.get(room.roomCode);
    if (local) clearTimeout(local.timer);
    this.privateRooms.delete(room.roomCode);
    try { await this.featureUsageService.refund(userId, 'privateBattle'); } catch { /* Preserve room cleanup even if quota refund fails. */ }
  }

  @SubscribeMessage('battle:queue:join')
  async joinQueue(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload?: QueueJoinPayload,
  ): Promise<void> {
    const userId = client.data.userId as string | undefined;

    if (!userId) {
      client.emit('battle:error', {
        message: 'Avval tizimga kiring.',
      });
      return;
    }

    if (await this.battleStateStore.findPrivateRoomForHost(userId)) {
      client.emit('battle:error', { message: 'Avval xususiy taklif xonasini bekor qiling.' });
      return;
    }

    const mode = payload?.mode === 'ranked' ? 'ranked' : 'casual';
    const rawCategory = payload?.categoryId || 'general';

    const categoryId = /^[a-zA-Z0-9_-]{1,60}$/.test(rawCategory)
      ? rawCategory
      : 'general';

    const queueKey = `battle:queue:${mode}:${categoryId}`;

    try {
      const previousQueue = this.queuedSockets.get(client.id);

      if (previousQueue) {
        await this.battleService.leaveQueue(
          previousQueue,
          userId,
          client.id,
        );
        this.queuedSockets.delete(client.id);
      }

      const opponent = await this.battleService.joinQueue(
        queueKey,
        userId,
        client.id,
      );

      if (!opponent) {
        this.queuedSockets.set(client.id, queueKey);

        client.emit('battle:queue:waiting', {
          status: 'waiting',
          mode,
          categoryId,
          message: 'Raqib qidirilmoqda...',
        });

        return;
      }

      const separator = opponent.indexOf(':');

      if (separator <= 0) {
        throw new Error('Navbatdagi raqib ma’lumoti noto‘g‘ri.');
      }

      const opponentId = opponent.slice(0, separator);
      const opponentSocketId = opponent.slice(separator + 1);

      if (opponentId === userId) {
        throw new BadRequestException(
          'O‘zingiz bilan Battle o‘ynay olmaysiz.',
        );
      }

      // The opponent may be connected to a different API replica.
      // Socket.IO's Redis adapter makes fetchSockets() cluster-aware, unlike
      // Namespace.sockets.get(), which only inspects this process.
      const opponentSockets = await this.server
        .in(opponentSocketId)
        .fetchSockets();
      const opponentSocket = opponentSockets.find(
        (socket) => socket.data.userId === opponentId,
      );

      if (!opponentSocket) {
        const nextOpponent = await this.battleService.joinQueue(
          queueKey,
          userId,
          client.id,
        );

        if (!nextOpponent) {
          this.queuedSockets.set(client.id, queueKey);

          client.emit('battle:queue:waiting', {
            status: 'waiting',
            mode,
            categoryId,
            message: 'Raqib qidirilmoqda...',
          });

          return;
        }

        client.emit('battle:error', {
          message: 'Raqib ulanishida muammo. Qayta urinib ko‘ring.',
        });

        return;
      }

      this.queuedSockets.delete(client.id);
      this.queuedSockets.delete(opponentSocketId);

      const match = await this.battleService.createMatch(
        opponentId,
        userId,
        mode,
      );

      const room = `battle:${match.roomCode}`;

      await Promise.all([
        client.join(room),
        opponentSocket.join(room),
      ]);

      const matchInfo = {
        matchId: match.id,
        roomCode: match.roomCode,
        mode: match.mode,
        status: 'matched',
        players: [
          {
            id: opponentId,
            username: opponentSocket.data.username,
          },
          {
            id: userId,
            username: client.data.username,
          },
        ],
        message: 'Raqib topildi! Battle boshlanmoqda.',
      };

      client.emit('battle:matched', matchInfo);
      opponentSocket.emit('battle:matched', matchInfo);

      this.logger.log(`Battle xonasi yaratildi: ${match.roomCode}`);

      await this.startBattle(
        match.id,
        match.roomCode,
        mode,
        opponentId,
        userId,
        opponentSocket,
        client,
        categoryId,
      );
    } catch (error) {
      this.logger.error(
        'Battle navbatida xatolik:',
        error instanceof Error ? error.stack : String(error),
      );

      client.emit('battle:error', {
        message:
          error instanceof Error
            ? error.message
            : 'Battle navbatida xatolik.',
      });
    }
  }

  private async startBattle(
    matchId: string,
    roomCode: string,
    mode: string,
    playerOneId: string,
    playerTwoId: string,
    playerOneSocket: Pick<Socket, 'id' | 'data' | 'join' | 'emit'>,
    playerTwoSocket: Pick<Socket, 'id' | 'data' | 'join' | 'emit'>,
    categoryId: string,
  ): Promise<boolean> {
    try {
      const questions = await this.battleService.prepareQuestions(
        matchId,
        categoryId === 'general' ? null : categoryId,
        'uz',
        'medium',
      );

      if (questions.length !== 10) {
        throw new Error('Battle uchun 10 ta savol tayyorlanmadi.');
      }

      await this.battleService.markMatchStarted(matchId);

      const room = `battle:${roomCode}`;

      const battle: ActiveBattle = {
        matchId,
        room,
        roomCode,
        mode,
        playerIds: [playerOneId, playerTwoId],
        usernames: {
          [playerOneId]: String(playerOneSocket.data.username || ''),
          [playerTwoId]: String(playerTwoSocket.data.username || ''),
        },
        socketIds: {
          [playerOneId]: playerOneSocket.id,
          [playerTwoId]: playerTwoSocket.id,
        },
        questions,
        scores: {
          [playerOneId]: 0,
          [playerTwoId]: 0,
        },
        questionIndex: 0,
        answers: {},
        results: [],
        deadline: 0,
        timer: null,
        nextTimer: null,
        disconnectTimers: new Map(),
        resolving: false,
        questionResolved: false,
        readyPlayers: new Set<string>(),
        disconnectedAt: {},
      };

      await this.persistBattle(battle);
      this.activeBattles.set(matchId, battle);

      const battleUsers = await this.userRepository.find({
        where: { id: In(battle.playerIds) },
        select: {
          id: true,
          displayName: true,
          avatarUrl: true,
          level: true,
          rankPoints: true,
        },
      });
      const playersById = new Map(battleUsers.map((player) => [player.id, player]));
      const players = battle.playerIds.map((id) => {
        const player = playersById.get(id);
        const rankPoints = player?.rankPoints ?? 0;
        const rankTier = rankPoints >= 1400 ? 'Grandmaster'
          : rankPoints >= 1100 ? 'Master'
            : rankPoints >= 800 ? 'Diamond'
              : rankPoints >= 600 ? 'Platinum'
                : rankPoints >= 400 ? 'Gold'
                  : rankPoints >= 200 ? 'Silver' : 'Bronze';
        return {
          id,
          displayName: player?.displayName || 'ZukkoLab foydalanuvchisi',
          avatarUrl: player?.avatarUrl ?? null,
          level: player?.level ?? 1,
          rankPoints,
          rankTier,
        };
      });

      this.server.to(room).emit('battle:started', {
        matchId,
        roomCode,
        mode,
        totalQuestions: questions.length,
        questionDuration: this.questionDuration / 1000,
        players,
        message: 'Battle boshlandi!',
      });

      await this.sendQuestion(battle);
      return true;
    } catch (error) {
      this.logger.error(
        `Battle boshlashda xato (${roomCode}):`,
        error instanceof Error ? error.stack : String(error),
      );

      await this.battleService.cancelMatch(matchId).catch(() => undefined);

      this.server.to(`battle:${roomCode}`).emit('battle:error', {
        message: 'Battle boshlanmadi. Qayta urinib ko‘ring.',
      });

      this.server.to(`battle:${roomCode}`).emit('battle:cancelled', {
        matchId,
        reason: 'Savollarni tayyorlashda xatolik.',
      });
      return false;
    }
  }

  private async sendQuestion(battle: ActiveBattle): Promise<void> {
    if (battle.questionIndex >= battle.questions.length) {
      void this.completeBattle(battle);
      return;
    }

    const question = battle.questions[battle.questionIndex];

    battle.answers = {};
    battle.resolving = false;
    battle.questionResolved = false;
    battle.readyPlayers.clear();
    battle.deadline = Date.now() + this.questionDuration;

    if (battle.timer) {
      clearTimeout(battle.timer);
    }

    const publicQuestion = {
      matchId: battle.matchId,
      questionId: question.id,
      questionIndex: battle.questionIndex,
      totalQuestions: battle.questions.length,
      question: question.question,
      options: question.options,
      duration: this.questionDuration / 1000,
      endsAt: battle.deadline,
    };

    await this.persistBattle(battle);

    this.server.to(battle.room).emit(
      'battle:question',
      publicQuestion,
    );

    battle.timerQuestionIndex = battle.questionIndex;
    battle.timer = setTimeout(() => {
      battle.timer = null;
      battle.timerQuestionIndex = undefined;
      void this.resolveQuestion(battle);
    }, this.questionDuration);
  }

  @SubscribeMessage('battle:answer')
  async submitAnswer(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: AnswerPayload,
  ): Promise<void> {
    const userId = client.data.userId as string | undefined;

    if (!userId || !payload?.matchId) {
      client.emit('battle:error', {
        message: 'Javob yuborish ma’lumoti noto‘g‘ri.',
      });
      return;
    }

    const battle = await this.getActiveBattle(payload.matchId);

    if (!battle || !battle.playerIds.includes(userId)) {
      client.emit('battle:error', {
        message: 'Faol Battle topilmadi.',
      });
      return;
    }

    if (
      !Number.isInteger(payload.answerIndex) ||
      payload.answerIndex! < 0 ||
      payload.answerIndex! > 3
    ) {
      client.emit('battle:error', {
        message: 'Javob varianti noto‘g‘ri.',
      });
      return;
    }

    const recorded = await this.battleStateStore.recordAnswer(
      payload.matchId,
      userId,
      client.id,
      payload.questionIndex!,
      payload.answerIndex!,
    );

    if (!recorded.accepted) {
      const messages: Record<string, string> = {
        missing: 'Faol Battle topilmadi.',
        socket: 'Bu Battle uchun faol ulanish emas.',
        resolving: 'Savol natijasi hisoblanmoqda.',
        expired: 'Bu savolning vaqti tugagan yoki savol eskirgan.',
        duplicate: 'Bu savolga javob berib bo‘lgansiz.',
      };
      client.emit('battle:error', {
        message: messages[recorded.reason || ''] || 'Javob qabul qilinmadi.',
      });
      if (recorded.reason === 'expired') await this.resolveQuestion(battle);
      return;
    }

    battle.answers[userId] = payload.answerIndex!;
    client.emit('battle:answer:accepted', {
      matchId: battle.matchId,
      questionIndex: payload.questionIndex,
      accepted: true,
    });

    if (recorded.allAnswered) await this.resolveQuestion(battle);
  }

  private async resolveQuestion(battle: ActiveBattle): Promise<void> {
    if (
      battle.resolving ||
      !this.activeBattles.has(battle.matchId)
    ) {
      return;
    }

    const claimed = await this.battleStateStore.claimQuestionResolution(
      battle.matchId,
      battle.questionIndex,
    );
    if (!claimed) return;
    this.applySnapshot(battle, claimed);
    battle.resolving = true;

    if (battle.timer) {
      clearTimeout(battle.timer);
      battle.timer = null;
    }
    battle.timerQuestionIndex = undefined;

    const question = battle.questions[battle.questionIndex];

    if (!question) {
      battle.resolving = false;
      await this.completeBattle(battle);
      return;
    }

    const answers: Record<string, number | null> = {};
    const points: Record<string, number> = {};

    for (const playerId of battle.playerIds) {
      const answer = Object.prototype.hasOwnProperty.call(
        battle.answers,
        playerId,
      )
        ? battle.answers[playerId]
        : null;

      answers[playerId] = answer;

      const earnedPoints =
        answer !== null && answer === question.correctAnswer ? 100 : 0;

      points[playerId] = earnedPoints;
      battle.scores[playerId] += earnedPoints;
    }

    const result: BattleQuestionResult = {
      questionId: question.id,
      questionIndex: battle.questionIndex,
      correctAnswer: question.correctAnswer,
      answers,
      points,
      explanation: question.explanation,
      question: question.question,
      options: [...question.options],
    };

    battle.results.push(result);

    try {
      await this.battleService.saveProgress(
        battle.matchId,
        battle.results,
        battle.scores,
      );
    } catch (error) {
      battle.results.pop();

      for (const playerId of battle.playerIds) {
        battle.scores[playerId] -= points[playerId] ?? 0;
      }

      battle.resolving = false;
      await this.persistBattle(battle).catch(() => undefined);

      this.logger.error(
        'Battle natijasini saqlashda xato:',
        error instanceof Error ? error.stack : String(error),
      );

      this.server.to(battle.room).emit('battle:error', {
        message:
          'Natijani saqlashda xatolik yuz berdi. Iltimos, qayta urinib ko‘ring.',
      });

      battle.timer = setTimeout(() => {
        void this.resolveQuestion(battle);
      }, 3000);

      return;
    }

    this.server.to(battle.room).emit('battle:question:result', {
      matchId: battle.matchId,
      questionIndex: battle.questionIndex,
      correctAnswer: question.correctAnswer,
      answers,
      points,
      scores: battle.scores,
      explanation: question.explanation,
    });

    battle.questionResolved = true;
    await this.persistBattle(battle);
    this.emitNextReadyStatus(battle);
    await this.advanceIfReady(battle);
  }

  @SubscribeMessage('battle:next:ready')
  async markNextQuestionReady(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: NextReadyPayload,
  ): Promise<void> {
    const userId = client.data.userId as string | undefined;
    const matchId = payload?.matchId;

    if (!userId || !matchId || !Number.isInteger(payload.questionIndex)) {
      client.emit('battle:error', {
        message: 'Keyingi savolga tayyorlanish ma’lumoti noto‘g‘ri.',
      });
      return;
    }

    const battle = await this.getActiveBattle(matchId);

    if (!battle || !battle.playerIds.includes(userId)) {
      client.emit('battle:error', { message: 'Faol Battle topilmadi.' });
      return;
    }

    if (payload.questionIndex !== battle.questionIndex) {
      client.emit('battle:error', {
        message: 'Bu savol uchun tayyorlanish muddati tugagan.',
      });
      return;
    }

    const updated = await this.battleStateStore.markPlayerReady(
      matchId,
      userId,
      client.id,
      payload.questionIndex!,
    );
    if (!updated) {
      client.emit('battle:error', { message: 'Keyingi savolga tayyorlanish ma’lumoti eskirgan.' });
      return;
    }
    this.applySnapshot(battle, updated);
    this.emitNextReadyStatus(battle);
    const timeExpired = Date.now() >= updated.deadline;

    if (timeExpired && !battle.questionResolved && !battle.resolving) {
      await this.resolveQuestion(battle);
      return;
    }

    await this.advanceIfReady(battle);
  }

  private emitNextReadyStatus(battle: ActiveBattle): void {
    this.server.to(battle.room).emit('battle:next:status', {
      matchId: battle.matchId,
      questionIndex: battle.questionIndex,
      readyPlayerIds: Array.from(battle.readyPlayers),
      readyCount: battle.readyPlayers.size,
      totalPlayers: battle.playerIds.length,
    });
  }

  private async advanceIfReady(battle: ActiveBattle): Promise<void> {
    if (!this.activeBattles.has(battle.matchId)) return;

    const advanced = await this.battleStateStore.claimAdvance(battle.matchId);
    if (!advanced) return;
    this.applySnapshot(battle, advanced);

    if (battle.nextTimer) {
      clearTimeout(battle.nextTimer);
      battle.nextTimer = null;
    }

    await this.sendQuestion(battle);
  }

  private async completeBattle(battle: ActiveBattle): Promise<void> {
    if (!this.activeBattles.has(battle.matchId) || battle.cancelled) {
      return;
    }

    if (battle.finishing) {
      return;
    }

    battle.finishing = true;

    if (battle.timer) {
      clearTimeout(battle.timer);
      battle.timer = null;
    }
    battle.timerQuestionIndex = undefined;

    if (battle.nextTimer) {
      clearTimeout(battle.nextTimer);
      battle.nextTimer = null;
    }

    const claimed = await this.battleStateStore.claimFinish(battle.matchId);
    if (!claimed) return;
    this.applySnapshot(battle, claimed);
    battle.finishing = true;

    try {
      const match = await this.battleService.finishMatch(
        battle.matchId,
        battle.scores,
        battle.results,
      );

      this.server.to(battle.room).emit('battle:finished', {
        matchId: battle.matchId,
        roomCode: battle.roomCode,
        scores: battle.scores,
        rankChanges: match.rankChanges,
        zcChanges: match.zcChanges,
        winnerId: match.winnerId,
        draw: match.winnerId === null,
        totalQuestions: battle.questions.length,
        message:
          match.winnerId === null
            ? 'Battle durang bilan yakunlandi!'
            : 'Battle yakunlandi!',
      });

      this.logger.log(`Battle yakunlandi: ${battle.roomCode}`);

      this.clearBattleTimers(battle);
      this.activeBattles.delete(battle.matchId);
      await this.battleStateStore.remove(battle.matchId);
    } catch (error) {
      battle.finishing = false;
      await this.persistBattle(battle).catch(() => undefined);

      this.logger.error(
        'Battle yakunlashda xato:',
        error instanceof Error ? error.stack : String(error),
      );

      const attempts = (battle.finishAttempts ?? 0) + 1;
      battle.finishAttempts = attempts;

      if (attempts <= 3) {
        const delay = attempts * 2000;

        this.logger.warn(
          `Battle yakunlash qayta uriniladi: ${battle.roomCode}. Urinish ${attempts}/3`,
        );

        setTimeout(() => {
          void this.completeBattle(battle);
        }, delay);
      } else {
        this.server.to(battle.room).emit('battle:error', {
          message:
            'Battle natijasini saqlashda xatolik. Iltimos, keyinroq qayta urinib ko‘ring.',
        });
      }
    }
  }

  @SubscribeMessage('battle:reconnect')
  async reconnectBattle(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: ReconnectPayload,
  ): Promise<void> {
    const userId = client.data.userId as string | undefined;
    const matchId = payload?.matchId;

    if (!userId || !matchId) {
      client.emit('battle:error', {
        message: 'Qayta ulanish ma’lumoti noto‘g‘ri.',
      });
      return;
    }

    const battle = await this.getActiveBattle(matchId);

    if (!battle || battle.cancelled || !battle.playerIds.includes(userId)) {
      client.emit('battle:reconnect:failed', {
        message: 'Davom etayotgan Battle topilmadi.',
      });
      return;
    }

    const latestState = await this.battleStateStore.get(matchId);
    if (latestState) this.applySnapshot(battle, latestState);

    const disconnectTimer = battle.disconnectTimers.get(userId);

    if (disconnectTimer) {
      clearTimeout(disconnectTimer);
      battle.disconnectTimers.delete(userId);
    }

    battle.socketIds[userId] = client.id;
    delete battle.disconnectedAt[userId];
    await this.persistBattle(battle);

    await client.join(battle.room);

    client.emit('battle:reconnected', {
      connected: true,
      matchId,
      roomCode: battle.roomCode,
      scores: battle.scores,
      questionIndex: battle.questionIndex,
      totalQuestions: battle.questions.length,
    });

    if (battle.questionIndex < battle.questions.length) {
      const question = battle.questions[battle.questionIndex];

      client.emit('battle:question', {
        matchId: battle.matchId,
        questionId: question.id,
        questionIndex: battle.questionIndex,
        totalQuestions: battle.questions.length,
        question: question.question,
        options: question.options,
        duration: Math.max(
          0,
          Math.ceil((battle.deadline - Date.now()) / 1000),
        ),
        endsAt: battle.deadline,
        alreadyAnswered: Object.prototype.hasOwnProperty.call(
          battle.answers,
          userId,
        ),
        alreadyReady: battle.readyPlayers.has(userId),
        readyPlayerIds: Array.from(battle.readyPlayers),
      });

      if (battle.questionResolved && battle.results.length > 0) {
        const result = battle.results[battle.results.length - 1];

        client.emit('battle:question:result', {
          matchId: battle.matchId,
          questionIndex: result.questionIndex,
          correctAnswer: result.correctAnswer,
          answers: result.answers,
          points: result.points,
          scores: battle.scores,
          explanation: result.explanation,
        });
      }

      this.emitNextReadyStatus(battle);
    }
  }

  @SubscribeMessage('battle:queue:cancel')
  async cancelQueue(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload?: QueueJoinPayload,
  ): Promise<void> {
    const userId = client.data.userId as string | undefined;

    if (!userId) {
      return;
    }

    const trackedQueue = this.queuedSockets.get(client.id);

    const mode = payload?.mode === 'ranked' ? 'ranked' : 'casual';
    const rawCategory = payload?.categoryId || 'general';

    const categoryId = /^[a-zA-Z0-9_-]{1,60}$/.test(rawCategory)
      ? rawCategory
      : 'general';

    const queueKey =
      trackedQueue || `battle:queue:${mode}:${categoryId}`;

    await this.battleService.leaveQueue(
      queueKey,
      userId,
      client.id,
    );

    this.queuedSockets.delete(client.id);

    client.emit('battle:queue:cancelled', {
      cancelled: true,
    });
  }

  @SubscribeMessage('battle:match:cancel')
  async cancelActiveBattle(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: ReconnectPayload,
  ): Promise<void> {
    const userId = client.data.userId as string | undefined;
    const matchId = payload?.matchId;

    if (!userId || !matchId) {
      return;
    }

    const battle = await this.getActiveBattle(matchId);

    if (!battle || !battle.playerIds.includes(userId)) {
      client.emit('battle:error', {
        message: 'Battle topilmadi.',
      });
      return;
    }

    if (battle.socketIds[userId] !== client.id) {
      client.emit('battle:error', {
        message: 'Bu Battle uchun faol ulanish emas.',
      });
      return;
    }

    try {
      await this.battleService.cancelMatch(matchId);

      this.server.to(battle.room).emit('battle:cancelled', {
        matchId,
        reason: 'O‘yin bekor qilindi.',
      });
    } finally {
      this.clearBattleTimers(battle);
      this.activeBattles.delete(matchId);
      await this.battleStateStore.remove(matchId);
    }
  }

  private clearBattleTimers(battle: ActiveBattle): void {
    if (battle.timer) {
      clearTimeout(battle.timer);
      battle.timer = null;
    }
    battle.timerQuestionIndex = undefined;

    if (battle.nextTimer) {
      clearTimeout(battle.nextTimer);
      battle.nextTimer = null;
    }

    for (const timer of battle.disconnectTimers.values()) {
      clearTimeout(timer);
    }

    battle.disconnectTimers.clear();
  }
}
