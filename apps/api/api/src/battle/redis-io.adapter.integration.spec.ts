import { INestApplicationContext } from '@nestjs/common';
import { jest } from '@jest/globals';
import { createServer, type Server as HttpServer } from 'node:http';
import { RedisIoAdapter } from './redis-io.adapter';

type TestWebSocket = {
  addEventListener(
    type: string,
    listener: (event: { data?: unknown; error?: unknown }) => void,
  ): void;
  send(data: string): void;
  close(): void;
};

interface TestSocketClient {
  socketId: string;
  waitForEvent(eventName: string): Promise<unknown>;
  close(): void;
}

const namespace = '/battle';
const namespaceConnectPrefix = `40${namespace},`;
const namespaceEventPrefix = `42${namespace},`;

async function connectTestClient(
  port: number,
  userId: string,
): Promise<TestSocketClient> {
  const WebSocketConstructor = (
    globalThis as unknown as {
      WebSocket: new (url: string) => TestWebSocket;
    }
  ).WebSocket;
  if (!WebSocketConstructor) {
    throw new Error('Node.js WebSocket global is required for this integration test.');
  }

  const socket = new WebSocketConstructor(
    `ws://127.0.0.1:${port}/socket.io/?EIO=4&transport=websocket&userId=${encodeURIComponent(userId)}`,
  );
  const queuedEvents = new Map<string, unknown[]>();
  const waiters = new Map<string, Array<(payload: unknown) => void>>();

  const waitForEvent = (eventName: string): Promise<unknown> => {
    const queued = queuedEvents.get(eventName);
    if (queued?.length) return Promise.resolve(queued.shift());
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        const listeners = waiters.get(eventName) || [];
        waiters.set(eventName, listeners.filter((listener) => listener !== onEvent));
        reject(new Error(`Timed out waiting for Socket.IO event: ${eventName}`));
      }, 5_000);
      const onEvent = (payload: unknown) => {
        clearTimeout(timer);
        resolve(payload);
      };
      const listeners = waiters.get(eventName) || [];
      listeners.push(onEvent);
      waiters.set(eventName, listeners);
    });
  };

  const socketId = await new Promise<string>((resolve, reject) => {
    socket.addEventListener('error', (event) => {
      reject(event.error || new Error('Socket.IO test client connection failed.'));
    });
    socket.addEventListener('message', (event) => {
      const message = String(event.data ?? '');
      if (message.startsWith('0')) {
        socket.send(namespaceConnectPrefix);
        return;
      }
      if (message.startsWith(namespaceConnectPrefix)) {
        const payload = message.slice(namespaceConnectPrefix.length);
        resolve((JSON.parse(payload) as { sid: string }).sid);
        return;
      }
      if (!message.startsWith(namespaceEventPrefix)) return;
      const [eventName, payload] = JSON.parse(
        message.slice(namespaceEventPrefix.length),
      ) as [string, unknown];
      const listeners = waiters.get(eventName);
      const listener = listeners?.shift();
      if (listener) listener(payload);
      else queuedEvents.set(eventName, [...(queuedEvents.get(eventName) || []), payload]);
    });
  });

  return { socketId, waitForEvent, close: () => socket.close() };
}

describe('RedisIoAdapter (two real Socket.IO API instances)', () => {
  jest.setTimeout(20_000);

  let adapterA: RedisIoAdapter;
  let adapterB: RedisIoAdapter;
  let ioA: ReturnType<RedisIoAdapter['createIOServer']>;
  let ioB: ReturnType<RedisIoAdapter['createIOServer']>;
  let hostClient: TestSocketClient;
  let guestClient: TestSocketClient;
  let httpServerA: HttpServer;
  let httpServerB: HttpServer;

  beforeAll(async () => {
    adapterA = new RedisIoAdapter({} as INestApplicationContext);
    adapterB = new RedisIoAdapter({} as INestApplicationContext);
    await Promise.all([adapterA.connectToRedis(), adapterB.connectToRedis()]);
    httpServerA = createServer();
    httpServerB = createServer();
    ioA = adapterA.createIOServer(
      httpServerA as unknown as number,
      { transports: ['websocket'] },
    );
    ioB = adapterB.createIOServer(
      httpServerB as unknown as number,
      { transports: ['websocket'] },
    );

    const namespaceA = ioA.of(namespace);
    const namespaceB = ioB.of(namespace);
    for (const battleNamespace of [namespaceA, namespaceB]) {
      battleNamespace.on('connection', (socket) => {
        socket.data.userId = socket.handshake.query.userId;
        void socket.join('cross-replica-room');
      });
    }

    await Promise.all([
      new Promise<void>((resolve, reject) => {
        httpServerA.once('error', reject);
        httpServerA.listen(0, '127.0.0.1', () => resolve());
      }),
      new Promise<void>((resolve, reject) => {
        httpServerB.once('error', reject);
        httpServerB.listen(0, '127.0.0.1', () => resolve());
      }),
    ]);
    const addressA = httpServerA.address();
    const addressB = httpServerB.address();
    if (!addressA || typeof addressA === 'string' || !addressB || typeof addressB === 'string') {
      throw new Error('Socket.IO integration servers did not bind to ephemeral TCP ports.');
    }

    [hostClient, guestClient] = await Promise.all([
      connectTestClient(addressA.port, 'host-user'),
      connectTestClient(addressB.port, 'guest-user'),
    ]);
  });

  afterAll(async () => {
    hostClient?.close();
    guestClient?.close();
    await Promise.all([
      ...[ioA, ioB]
        .filter((io): io is NonNullable<typeof ioA> => Boolean(io))
        .map((io) => new Promise<void>((resolve) => io.close(() => resolve()))),
      adapterA?.closeRedisConnections(),
      adapterB?.closeRedisConnections(),
    ]);
  });

  it('discovers and emits to a socket connected to the other API replica', async () => {
    const remoteSockets = await ioB.of(namespace).in(hostClient.socketId).fetchSockets();

    expect(remoteSockets).toHaveLength(1);
    expect(remoteSockets[0].data.userId).toBe('host-user');

    const received = hostClient.waitForEvent('battle:cross-replica-probe');
    remoteSockets[0].emit('battle:cross-replica-probe', { from: 'api-b' });

    await expect(received).resolves.toEqual({ from: 'api-b' });
  });

  it('broadcasts a Battle room event from one API replica to sockets on the other', async () => {
    const received = hostClient.waitForEvent('battle:room-probe');
    ioB.of(namespace).to('cross-replica-room').emit('battle:room-probe', {
      matchId: 'integration-match',
      from: 'api-b',
    });

    await expect(received).resolves.toEqual({
      matchId: 'integration-match',
      from: 'api-b',
    });
  });
});
