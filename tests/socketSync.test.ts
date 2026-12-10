import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { io as clientIo, type Socket } from 'socket.io-client';
import type { ClientToServerEvents, ServerToClientEvents } from '../shared/events.js';
import type { ChatMessage, PlaybackState, RoomMember } from '../shared/types.js';
import { createApp, type AppInstance } from '../server/index.js';

type TestSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

function waitForEvent<T>(socket: TestSocket, event: keyof ServerToClientEvents, predicate?: (arg: T) => boolean): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Timeout waiting for ${String(event)}`)), 5000);
    const handler = (arg: T) => {
      if (!predicate || predicate(arg)) {
        clearTimeout(timer);
        socket.off(event, handler as never);
        resolve(arg);
      }
    };
    socket.on(event, handler as never);
  });
}

describe('Socket.IO multi-client real-time sync & chat integration', () => {
  let instance: AppInstance;
  let baseUrl: string;

  beforeAll(async () => {
    instance = createApp({ databasePath: ':memory:', isProd: false });
    await new Promise<void>((resolve) => {
      instance.server.listen(0, '127.0.0.1', () => resolve());
    });
    const addr = instance.server.address();
    const port = typeof addr === 'object' && addr ? addr.port : 0;
    baseUrl = `http://127.0.0.1:${port}`;
  });

  afterAll(async () => {
    await instance.close();
  });

  it('syncs member list, video playback, single-delivery chat, and RTT ping across two clients', async () => {
    const res = await fetch(`${baseUrl}/api/rooms`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Integration Cinema', hostToken: 'host-1' })
    });
    expect(res.status).toBe(201);
    const { roomId } = (await res.json()) as { roomId: string };

    const clientA: TestSocket = clientIo(baseUrl, { transports: ['websocket'] });
    const clientB: TestSocket = clientIo(baseUrl, { transports: ['websocket'] });

    try {
      await Promise.all([
        new Promise<void>((r) => clientA.on('connect', () => r())),
        new Promise<void>((r) => clientB.on('connect', () => r()))
      ]);

      // Join Client A (Host)
      const joinA = await new Promise<{ ok: boolean; snapshot?: { members: RoomMember[] } }>((resolve) => {
        clientA.emit(
          'room:join',
          {
            roomId,
            profile: {
              clientToken: 'host-1',
              username: 'Alice',
              avatar: '🎬',
              color: '#dc2626',
              browserInfo: { browser: 'Chrome', version: '131', os: 'Linux', platform: 'Linux', isMobile: false }
            }
          },
          resolve
        );
      });
      expect(joinA.ok).toBe(true);
      expect(joinA.snapshot?.members).toHaveLength(1);

      // Join Client B -> B immediately sees BOTH Alice and Bob in snapshot with distinct browserInfo
      const membersUpdatedOnA = waitForEvent<RoomMember[]>(clientA, 'room:members', (m) => m.length === 2);
      const joinB = await new Promise<{ ok: boolean; snapshot?: { members: RoomMember[] } }>((resolve) => {
        clientB.emit(
          'room:join',
          {
            roomId,
            profile: {
              clientToken: 'guest-2',
              username: 'Bob',
              avatar: '🍿',
              color: '#2563eb',
              browserInfo: { browser: 'Firefox', version: '133', os: 'Windows', platform: 'Win32', isMobile: false }
            }
          },
          resolve
        );
      });
      expect(joinB.ok).toBe(true);
      expect(joinB.snapshot?.members).toHaveLength(2);
      expect(joinB.snapshot?.members.map((m) => m.browserInfo.browser).sort()).toEqual(['Chrome', 'Firefox']);
      await membersUpdatedOnA;

      // Client A loads a direct MP4 -> Client B receives playback:state
      const playbackOnB = waitForEvent<PlaybackState>(clientB, 'playback:state', (p) => Boolean(p.media));
      const loadAck = await new Promise<{ ok: boolean }>((resolve) => {
        clientA.emit(
          'media:load',
          {
            url: 'https://cdn.example.com/trailer.mp4',
            resolvedUrl: 'https://cdn.example.com/trailer.mp4',
            sourceType: 'direct',
            title: 'Trailer'
          },
          resolve
        );
      });
      expect(loadAck.ok).toBe(true);
      const loadedState = await playbackOnB;
      expect(loadedState.media?.title).toBe('Trailer');
      expect(loadedState.status).toBe('playing');

      // Client A seeks & pauses -> Client B receives exact authoritative position
      const pauseOnB = waitForEvent<PlaybackState>(clientB, 'playback:state', (p) => p.status === 'paused');
      clientA.emit('playback:command', { action: 'pause', position: 42.5 });
      const pausedState = await pauseOnB;
      expect(pausedState.position).toBeCloseTo(42.5, 1);

      // Chat message is delivered ONCE to both A and B (fixing v1 duplicate bug)
      const receivedOnA: ChatMessage[] = [];
      const receivedOnB: ChatMessage[] = [];
      clientA.on('chat:message', (m) => {
        if (m.type === 'user') receivedOnA.push(m);
      });
      clientB.on('chat:message', (m) => {
        if (m.type === 'user') receivedOnB.push(m);
      });

      const chatDone = waitForEvent<ChatMessage>(clientB, 'chat:message', (m) => m.content === 'Harika sahne 0:42');
      clientA.emit('chat:send', { content: 'Harika sahne 0:42' });
      await chatDone;
      await new Promise((r) => setTimeout(r, 100));

      expect(receivedOnA).toHaveLength(1);
      expect(receivedOnB).toHaveLength(1);

      // RTT time ping returns valid server timestamp
      const ping = await new Promise<{ clientSentAt: number; serverTime: number }>((resolve) => {
        clientA.emit('time:ping', 123456, resolve);
      });
      expect(ping.clientSentAt).toBe(123456);
      expect(ping.serverTime).toBeGreaterThan(0);
    } finally {
      clientA.disconnect();
      clientB.disconnect();
    }
  });
});
