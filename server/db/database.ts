import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import type { ChatMessage, MediaItem, PlaybackState, RoomSettings } from '../../shared/types.js';

export interface PersistedRoomRow {
  roomId: string;
  hostToken: string | null;
  modTokens: string[];
  settings: RoomSettings;
  passwordHash: string | null;
  playback: PlaybackState;
  updatedAt: number;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string | null): boolean {
  if (!storedHash) return true;
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

export class FenoDatabase {
  private db: DatabaseSync;

  constructor(dbPath: string) {
    if (dbPath !== ':memory:') {
      fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    }
    this.db = new DatabaseSync(dbPath);
    this.db.exec('PRAGMA journal_mode = WAL;');
    this.db.exec('PRAGMA foreign_keys = ON;');
    this.initSchema();
  }

  private initSchema(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS rooms (
        room_id TEXT PRIMARY KEY,
        host_token TEXT,
        mod_tokens_json TEXT NOT NULL DEFAULT '[]',
        settings_json TEXT NOT NULL,
        password_hash TEXT,
        playback_json TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS playlist_items (
        id TEXT PRIMARY KEY,
        room_id TEXT NOT NULL,
        position INTEGER NOT NULL,
        item_json TEXT NOT NULL,
        FOREIGN KEY (room_id) REFERENCES rooms(room_id) ON DELETE CASCADE
      );
      CREATE INDEX IF NOT EXISTS idx_playlist_room ON playlist_items(room_id, position);

      CREATE TABLE IF NOT EXISTS history_items (
        id TEXT PRIMARY KEY,
        room_id TEXT NOT NULL,
        played_at INTEGER NOT NULL,
        item_json TEXT NOT NULL,
        FOREIGN KEY (room_id) REFERENCES rooms(room_id) ON DELETE CASCADE
      );
      CREATE INDEX IF NOT EXISTS idx_history_room ON history_items(room_id, played_at DESC);

      CREATE TABLE IF NOT EXISTS chat_messages (
        id TEXT PRIMARY KEY,
        room_id TEXT NOT NULL,
        timestamp INTEGER NOT NULL,
        message_json TEXT NOT NULL,
        FOREIGN KEY (room_id) REFERENCES rooms(room_id) ON DELETE CASCADE
      );
      CREATE INDEX IF NOT EXISTS idx_chat_room ON chat_messages(room_id, timestamp DESC);
    `);
  }

  getRoom(roomId: string): PersistedRoomRow | null {
    const row = this.db
      .prepare(
        `SELECT room_id, host_token, mod_tokens_json, settings_json, password_hash, playback_json, updated_at
         FROM rooms WHERE room_id = ?`
      )
      .get(roomId) as
      | {
          room_id: string;
          host_token: string | null;
          mod_tokens_json: string;
          settings_json: string;
          password_hash: string | null;
          playback_json: string;
          updated_at: number;
        }
      | undefined;

    if (!row) return null;
    try {
      return {
        roomId: row.room_id,
        hostToken: row.host_token,
        modTokens: JSON.parse(row.mod_tokens_json),
        settings: JSON.parse(row.settings_json),
        passwordHash: row.password_hash,
        playback: JSON.parse(row.playback_json),
        updatedAt: row.updated_at
      };
    } catch {
      return null;
    }
  }

  upsertRoom(data: PersistedRoomRow): void {
    const now = Date.now();
    this.db
      .prepare(
        `INSERT INTO rooms (room_id, host_token, mod_tokens_json, settings_json, password_hash, playback_json, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(room_id) DO UPDATE SET
           host_token = excluded.host_token,
           mod_tokens_json = excluded.mod_tokens_json,
           settings_json = excluded.settings_json,
           password_hash = excluded.password_hash,
           playback_json = excluded.playback_json,
           updated_at = excluded.updated_at`
      )
      .run(
        data.roomId,
        data.hostToken,
        JSON.stringify(data.modTokens),
        JSON.stringify(data.settings),
        data.passwordHash,
        JSON.stringify(data.playback),
        now,
        now
      );
  }

  getPlaylist(roomId: string): MediaItem[] {
    const rows = this.db
      .prepare(`SELECT item_json FROM playlist_items WHERE room_id = ? ORDER BY position ASC`)
      .all(roomId) as { item_json: string }[];
    return rows
      .map((r) => {
        try {
          return JSON.parse(r.item_json) as MediaItem;
        } catch {
          return null;
        }
      })
      .filter((x): x is MediaItem => x !== null);
  }

  replacePlaylist(roomId: string, items: MediaItem[]): void {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      this.db.prepare(`DELETE FROM playlist_items WHERE room_id = ?`).run(roomId);
      const insert = this.db.prepare(
        `INSERT INTO playlist_items (id, room_id, position, item_json) VALUES (?, ?, ?, ?)`
      );
      items.forEach((item, index) => {
        insert.run(item.id, roomId, index, JSON.stringify(item));
      });
      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
  }

  getHistory(roomId: string, limit = 30): MediaItem[] {
    const rows = this.db
      .prepare(`SELECT item_json FROM history_items WHERE room_id = ? ORDER BY played_at DESC LIMIT ?`)
      .all(roomId, limit) as { item_json: string }[];
    return rows
      .map((r) => {
        try {
          return JSON.parse(r.item_json) as MediaItem;
        } catch {
          return null;
        }
      })
      .filter((x): x is MediaItem => x !== null);
  }

  addHistoryItem(roomId: string, item: MediaItem): void {
    const entryId = `${item.id}_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
    this.db
      .prepare(`INSERT OR REPLACE INTO history_items (id, room_id, played_at, item_json) VALUES (?, ?, ?, ?)`)
      .run(entryId, roomId, Date.now(), JSON.stringify(item));
    this.db
      .prepare(
        `DELETE FROM history_items WHERE room_id = ? AND id NOT IN (
          SELECT id FROM history_items WHERE room_id = ? ORDER BY played_at DESC LIMIT 40
        )`
      )
      .run(roomId, roomId);
  }

  getRecentMessages(roomId: string, limit = 80): ChatMessage[] {
    const rows = this.db
      .prepare(`SELECT message_json FROM chat_messages WHERE room_id = ? ORDER BY timestamp DESC LIMIT ?`)
      .all(roomId, limit) as { message_json: string }[];
    return rows
      .reverse()
      .map((r) => {
        try {
          return JSON.parse(r.message_json) as ChatMessage;
        } catch {
          return null;
        }
      })
      .filter((x): x is ChatMessage => x !== null);
  }

  addChatMessage(message: ChatMessage): void {
    this.db
      .prepare(`INSERT OR REPLACE INTO chat_messages (id, room_id, timestamp, message_json) VALUES (?, ?, ?, ?)`)
      .run(message.id, message.roomId, message.timestamp, JSON.stringify(message));
    this.db
      .prepare(
        `DELETE FROM chat_messages WHERE room_id = ? AND id NOT IN (
          SELECT id FROM chat_messages WHERE room_id = ? ORDER BY timestamp DESC LIMIT 150
        )`
      )
      .run(message.roomId, message.roomId);
  }

  pruneStaleRooms(maxAgeMs: number): number {
    const cutoff = Date.now() - maxAgeMs;
    const result = this.db.prepare(`DELETE FROM rooms WHERE updated_at < ?`).run(cutoff);
    return Number(result.changes);
  }

  close(): void {
    this.db.close();
  }
}
