import 'dotenv/config';
import path from 'node:path';
import type { IceServerConfig } from '../shared/types.js';

const DEFAULT_ICE_SERVERS: IceServerConfig[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' }
];

function parseIceServers(raw?: string): IceServerConfig[] {
  if (!raw || !raw.trim()) return DEFAULT_ICE_SERVERS;
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed;
    }
  } catch {
    console.warn('[config] Invalid WEBRTC_ICE_SERVERS JSON, falling back to default STUN servers.');
  }
  return DEFAULT_ICE_SERVERS;
}

export const config = {
  port: Number(process.env.PORT) || 3000,
  host: process.env.HOST || '0.0.0.0',
  nodeEnv: process.env.NODE_ENV || 'development',
  isProd: process.env.NODE_ENV === 'production',
  databasePath:
    process.env.DATABASE_PATH === ':memory:'
      ? ':memory:'
      : path.resolve(process.cwd(), process.env.DATABASE_PATH || './data/fenow2g.db'),
  corsOrigin: process.env.CORS_ORIGIN || '*',
  youtubeApiKey: process.env.YOUTUBE_API_KEY?.trim() || '',
  iceServers: parseIceServers(process.env.WEBRTC_ICE_SERVERS),
  roomRetentionDays: Math.max(1, Number(process.env.ROOM_RETENTION_DAYS) || 14)
};
