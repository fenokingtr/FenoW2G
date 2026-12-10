import { io, type Socket } from 'socket.io-client';
import type { ClientToServerEvents, ServerToClientEvents } from '@shared/events';

export type TypedClientSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

export function createRoomSocket(): TypedClientSocket {
  return io({
    autoConnect: true,
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 800,
    reconnectionDelayMax: 5000,
    transports: ['websocket', 'polling']
  });
}
