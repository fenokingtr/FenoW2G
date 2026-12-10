import { afterEach, describe, expect, it } from 'vitest';
import { FenoDatabase } from '../server/db/database.js';
import { computeAuthoritativePosition, RoomManager } from '../server/services/roomManager.js';
import type { BrowserInfo, MediaItem } from '../shared/types.js';

const BROWSER: BrowserInfo = {
  browser: 'Chrome',
  version: '131.0',
  os: 'Linux',
  platform: 'Linux',
  isMobile: false
};

describe('RoomManager core logic & SQLite persistence', () => {
  let db: FenoDatabase;
  let manager: RoomManager;

  afterEach(() => {
    manager?.dispose();
    db?.close();
  });

  it('computes authoritative elapsed playback position accurately with playbackRate', () => {
    const now = 1_700_000_010_000;
    const pos = computeAuthoritativePosition(
      {
        media: {
          id: 'm1',
          url: 'https://youtu.be/dQw4w9WgXcQ',
          sourceType: 'youtube',
          title: 'Test',
          addedBy: 'Host',
          addedAt: now - 10_000
        },
        status: 'playing',
        position: 20,
        playbackRate: 1.5,
        updatedAt: now - 10_000,
        updatedBy: 'Host'
      },
      now
    );
    expect(pos).toBeCloseTo(35, 3);
  });

  it('enforces password protection, room lock, and host-only control permissions', () => {
    db = new FenoDatabase(':memory:');
    manager = new RoomManager(db);

    const created = manager.createRoom({
      name: 'Secret Cinema',
      password: 'topsecret',
      controlMode: 'host-only',
      hostToken: 'host-tok-1'
    });

    // Guest without password fails
    const noPw = manager.joinRoom({
      roomId: created.roomId,
      socketId: 'sock-guest',
      clientToken: 'guest-tok-1',
      username: 'Guest',
      avatar: '🍿',
      color: '#dc2626',
      browserInfo: BROWSER
    });
    expect(noPw.ok).toBe(false);
    if (!noPw.ok) expect(noPw.error).toBe('PASSWORD_REQUIRED');

    // Guest with wrong password fails
    const badPw = manager.joinRoom({
      roomId: created.roomId,
      socketId: 'sock-guest',
      clientToken: 'guest-tok-1',
      username: 'Guest',
      avatar: '🍿',
      color: '#dc2626',
      browserInfo: BROWSER,
      password: 'wrong'
    });
    expect(badPw.ok).toBe(false);
    if (!badPw.ok) expect(badPw.error).toBe('INVALID_PASSWORD');

    // Host joins without needing password
    const hostJoin = manager.joinRoom({
      roomId: created.roomId,
      socketId: 'sock-host',
      clientToken: 'host-tok-1',
      username: 'Feno',
      avatar: '🎬',
      color: '#dc2626',
      browserInfo: BROWSER
    });
    expect(hostJoin.ok).toBe(true);
    if (!hostJoin.ok) return;
    expect(hostJoin.member.role).toBe('host');

    // Guest joins with valid password
    const guestJoin = manager.joinRoom({
      roomId: created.roomId,
      socketId: 'sock-guest',
      clientToken: 'guest-tok-1',
      username: 'Guest',
      avatar: '🍿',
      color: '#2563eb',
      browserInfo: BROWSER,
      password: 'topsecret'
    });
    expect(guestJoin.ok).toBe(true);
    if (!guestJoin.ok) return;

    // Host-only mode rejects guest playback command
    const guestCmd = manager.applyPlaybackCommand(guestJoin.room, guestJoin.member, {
      action: 'play',
      position: 5
    });
    expect(guestCmd.ok).toBe(false);
    expect(guestCmd.error).toBe('NO_PERMISSION');

    // Promote guest to mod -> now can control playback
    manager.setMemberRole(hostJoin.room, hostJoin.member, 'sock-guest', 'mod');
    const modCmd = manager.applyPlaybackCommand(guestJoin.room, guestJoin.member, {
      action: 'play',
      position: 5
    });
    expect(modCmd.ok).toBe(true);

    // Locking room blocks new guests
    manager.updateSettings(hostJoin.room, hostJoin.member, { locked: true });
    const thirdJoin = manager.joinRoom({
      roomId: created.roomId,
      socketId: 'sock-third',
      clientToken: 'third-tok',
      username: 'Late',
      avatar: '🎧',
      color: '#16a34a',
      browserInfo: BROWSER,
      password: 'topsecret'
    });
    expect(thirdJoin.ok).toBe(false);
    if (!thirdJoin.ok) expect(thirdJoin.error).toBe('ROOM_LOCKED');
  });

  it('manages playlist reorder, auto-advance, history, polls, and persists to SQLite', () => {
    db = new FenoDatabase(':memory:');
    manager = new RoomManager(db);

    const { roomId } = manager.createRoom({ name: 'Queue Test', hostToken: 'tok-h' });
    const joined = manager.joinRoom({
      roomId,
      socketId: 's1',
      clientToken: 'tok-h',
      username: 'Host',
      avatar: '🎬',
      color: '#dc2626',
      browserInfo: BROWSER
    });
    expect(joined.ok).toBe(true);
    if (!joined.ok) return;

    const makeItem = (id: string, title: string): MediaItem => ({
      id,
      url: `https://cdn.example.com/${id}.mp4`,
      resolvedUrl: `https://cdn.example.com/${id}.mp4`,
      sourceType: 'direct',
      title,
      addedBy: 'Host',
      addedAt: Date.now()
    });

    // First item auto-loads onto empty stage
    const r1 = manager.addToPlaylist(joined.room, joined.member, makeItem('v1', 'First'));
    expect(r1.autoLoaded).toBe(true);
    expect(joined.room.playback.media?.id).toBe('v1');

    // Next two items queue up
    manager.addToPlaylist(joined.room, joined.member, makeItem('v2', 'Second'));
    manager.addToPlaylist(joined.room, joined.member, makeItem('v3', 'Third'));
    expect(joined.room.playlist.map((i) => i.id)).toEqual(['v2', 'v3']);

    // Reorder playlist
    manager.reorderPlaylist(joined.room, joined.member, ['v3', 'v2']);
    expect(joined.room.playlist.map((i) => i.id)).toEqual(['v3', 'v2']);

    // Advance pushes v1 to history and starts v3
    const advanced = manager.advanceToNext(joined.room, 'Host');
    expect(advanced).toBe(true);
    expect(joined.room.playback.media?.id).toBe('v3');
    expect(joined.room.history[0]?.id).toBe('v1');

    // Poll voting switches cleanly per clientToken
    const poll = manager.createPoll(joined.room, joined.member, 'Next movie?', ['Matrix', 'Interstellar']);
    expect(poll).not.toBeNull();
    if (poll) {
      manager.votePoll(joined.room, joined.member, poll.id, poll.options[0].id);
      expect(poll.options[0].voterTokens).toEqual(['tok-h']);
      manager.votePoll(joined.room, joined.member, poll.id, poll.options[1].id);
      expect(poll.options[0].voterTokens).toEqual([]);
      expect(poll.options[1].voterTokens).toEqual(['tok-h']);
    }

    // Verify SQLite reload restores room settings, playback, playlist, and history
    const reloadedManager = new RoomManager(db);
    const reloaded = reloadedManager.getOrLoadRoom(roomId, false);
    expect(reloaded).not.toBeNull();
    expect(reloaded?.settings.name).toBe('Queue Test');
    expect(reloaded?.playback.media?.id).toBe('v3');
    expect(reloaded?.playlist.map((i) => i.id)).toEqual(['v2']);
    expect(reloaded?.history[0]?.id).toBe('v1');
    reloadedManager.dispose();
  });
});
