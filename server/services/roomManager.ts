import crypto from 'node:crypto';
import type {
  BrowserInfo,
  ChatMessage,
  ChatReplyRef,
  ControlMode,
  FloatingReaction,
  MediaItem,
  PlaybackState,
  RoomMember,
  RoomPoll,
  RoomSettings,
  RoomSnapshot,
  UserRole,
  VoiceState
} from '../../shared/types.js';
import type { SyncCommandPayload, UpdateSettingsPayload } from '../../shared/events.js';
import { FenoDatabase, hashPassword, verifyPassword } from '../db/database.js';

export interface ActiveRoom {
  roomId: string;
  hostToken: string | null;
  modTokens: Set<string>;
  mutedTokens: Set<string>;
  kickedTokens: Map<string, number>; // clientToken -> expiresAt
  settings: RoomSettings;
  passwordHash: string | null;
  playback: PlaybackState;
  members: Map<string, RoomMember>; // socketId -> member
  playlist: MediaItem[];
  history: MediaItem[];
  messages: ChatMessage[];
  activePoll: RoomPoll | null;
  hostTransferTimer: ReturnType<typeof setTimeout> | null;
}

const KICK_COOLDOWN_MS = 5 * 60 * 1000;
const HOST_GRACE_MS = 15 * 1000;
const ROOM_ID_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';

export function generateId(length = 10): string {
  const bytes = crypto.randomBytes(length);
  let out = '';
  for (let i = 0; i < length; i++) {
    out += ROOM_ID_ALPHABET[bytes[i] % ROOM_ID_ALPHABET.length];
  }
  return out;
}

export function isValidRoomId(roomId: string): boolean {
  return /^[a-zA-Z0-9_-]{4,32}$/.test(roomId);
}

export function computeAuthoritativePosition(playback: PlaybackState, now = Date.now()): number {
  if (!playback.media) return 0;
  if (playback.status !== 'playing') return Math.max(0, playback.position);
  const elapsedSec = Math.max(0, (now - playback.updatedAt) / 1000);
  const computed = playback.position + elapsedSec * playback.playbackRate;
  if (playback.media.duration && playback.media.duration > 0) {
    return Math.min(computed, playback.media.duration);
  }
  return Math.max(0, computed);
}

export class RoomManager {
  private rooms = new Map<string, ActiveRoom>();
  private db: FenoDatabase;

  constructor(db: FenoDatabase) {
    this.db = db;
  }

  getActiveRoomCount(): number {
    return this.rooms.size;
  }

  createRoom(options: {
    name?: string;
    password?: string;
    controlMode?: ControlMode;
    hostToken?: string;
  }): { roomId: string; settings: RoomSettings } {
    let roomId = generateId(8);
    while (this.rooms.has(roomId) || this.db.getRoom(roomId)) {
      roomId = generateId(8);
    }

    const cleanPassword = options.password?.trim() || '';
    const settings: RoomSettings = {
      name: (options.name?.trim() || `Feno Oda #${roomId.slice(0, 4).toUpperCase()}`).slice(0, 60),
      controlMode: options.controlMode || 'everyone',
      locked: false,
      hasPassword: cleanPassword.length > 0,
      loopMode: 'none',
      shuffle: false
    };

    const room: ActiveRoom = {
      roomId,
      hostToken: options.hostToken || null,
      modTokens: new Set(),
      mutedTokens: new Set(),
      kickedTokens: new Map(),
      settings,
      passwordHash: cleanPassword ? hashPassword(cleanPassword) : null,
      playback: {
        media: null,
        status: 'paused',
        position: 0,
        playbackRate: 1,
        updatedAt: Date.now(),
        updatedBy: null
      },
      members: new Map(),
      playlist: [],
      history: [],
      messages: [],
      activePoll: null,
      hostTransferTimer: null
    };

    this.rooms.set(roomId, room);
    this.persistRoom(room);
    return { roomId, settings };
  }

  getOrLoadRoom(roomId: string, createIfMissing = true): ActiveRoom | null {
    if (!isValidRoomId(roomId)) return null;
    const existing = this.rooms.get(roomId);
    if (existing) return existing;

    const persisted = this.db.getRoom(roomId);
    if (persisted) {
      // Ensure playback position reflects elapsed time only if paused; on cold load after restart, pause cleanly
      const playback: PlaybackState = {
        ...persisted.playback,
        status: persisted.playback.media ? 'paused' : 'paused',
        updatedAt: Date.now()
      };
      const loaded: ActiveRoom = {
        roomId: persisted.roomId,
        hostToken: persisted.hostToken,
        modTokens: new Set(persisted.modTokens),
        mutedTokens: new Set(),
        kickedTokens: new Map(),
        settings: persisted.settings,
        passwordHash: persisted.passwordHash,
        playback,
        members: new Map(),
        playlist: this.db.getPlaylist(roomId),
        history: this.db.getHistory(roomId),
        messages: this.db.getRecentMessages(roomId),
        activePoll: null,
        hostTransferTimer: null
      };
      this.rooms.set(roomId, loaded);
      return loaded;
    }

    if (!createIfMissing) return null;

    const settings: RoomSettings = {
      name: `Feno Oda #${roomId.slice(0, 4).toUpperCase()}`,
      controlMode: 'everyone',
      locked: false,
      hasPassword: false,
      loopMode: 'none',
      shuffle: false
    };

    const created: ActiveRoom = {
      roomId,
      hostToken: null,
      modTokens: new Set(),
      mutedTokens: new Set(),
      kickedTokens: new Map(),
      settings,
      passwordHash: null,
      playback: {
        media: null,
        status: 'paused',
        position: 0,
        playbackRate: 1,
        updatedAt: Date.now(),
        updatedBy: null
      },
      members: new Map(),
      playlist: [],
      history: [],
      messages: [],
      activePoll: null,
      hostTransferTimer: null
    };

    this.rooms.set(roomId, created);
    this.persistRoom(created);
    return created;
  }

  checkRoom(roomId: string): {
    exists: boolean;
    name?: string;
    hasPassword?: boolean;
    locked?: boolean;
    memberCount: number;
  } {
    const room = this.getOrLoadRoom(roomId, false);
    if (!room) return { exists: false, memberCount: 0 };
    return {
      exists: true,
      name: room.settings.name,
      hasPassword: room.settings.hasPassword,
      locked: room.settings.locked,
      memberCount: room.members.size
    };
  }

  joinRoom(params: {
    roomId: string;
    socketId: string;
    clientToken: string;
    username: string;
    avatar: string;
    color: string;
    browserInfo: BrowserInfo;
    password?: string;
  }): { ok: true; room: ActiveRoom; member: RoomMember; snapshot: RoomSnapshot } | { ok: false; error: 'ROOM_LOCKED' | 'PASSWORD_REQUIRED' | 'INVALID_PASSWORD' | 'BANNED' | 'INVALID_ROOM' } {
    const room = this.getOrLoadRoom(params.roomId, true);
    if (!room) return { ok: false, error: 'INVALID_ROOM' };

    const now = Date.now();
    const banExpiry = room.kickedTokens.get(params.clientToken);
    if (banExpiry && banExpiry > now) {
      return { ok: false, error: 'BANNED' };
    } else if (banExpiry) {
      room.kickedTokens.delete(params.clientToken);
    }

    const isReturningHost = room.hostToken === params.clientToken;
    const isReturningMod = room.modTokens.has(params.clientToken);

    if (room.settings.locked && !isReturningHost && !isReturningMod) {
      return { ok: false, error: 'ROOM_LOCKED' };
    }

    if (room.passwordHash && !isReturningHost && !isReturningMod) {
      if (!params.password) {
        return { ok: false, error: 'PASSWORD_REQUIRED' };
      }
      if (!verifyPassword(params.password, room.passwordHash)) {
        return { ok: false, error: 'INVALID_PASSWORD' };
      }
    }

    // Assign host if room has no host yet
    if (!room.hostToken) {
      room.hostToken = params.clientToken;
      this.persistRoom(room);
    }

    // Cancel pending host transfer if host returned in time
    if (room.hostToken === params.clientToken && room.hostTransferTimer) {
      clearTimeout(room.hostTransferTimer);
      room.hostTransferTimer = null;
    }

    const role: UserRole =
      room.hostToken === params.clientToken
        ? 'host'
        : room.modTokens.has(params.clientToken)
        ? 'mod'
        : 'member';

    const member: RoomMember = {
      socketId: params.socketId,
      clientToken: params.clientToken,
      username: params.username.trim().slice(0, 24) || 'Misafir',
      avatar: params.avatar.trim().slice(0, 4) || '🎬',
      color: /^#[0-9a-fA-F]{6}$/.test(params.color) ? params.color : '#e11d48',
      role,
      muted: room.mutedTokens.has(params.clientToken),
      browserInfo: params.browserInfo,
      joinedAt: now,
      voiceState: {
        inCall: false,
        micOn: false,
        camOn: false,
        screenSharing: false
      }
    };

    // Deduplicate lingering socket for the same clientToken on fast reconnect/revisit
    for (const [existingSocketId, existingMember] of room.members.entries()) {
      if (existingMember.clientToken === params.clientToken && existingSocketId !== params.socketId) {
        room.members.delete(existingSocketId);
      }
    }

    room.members.set(params.socketId, member);

    const snapshot = this.buildSnapshot(room, params.socketId);
    return { ok: true, room, member, snapshot };
  }

  leaveRoom(
    roomId: string,
    socketId: string,
    onHostTransferred?: (room: ActiveRoom, newHost: RoomMember) => void
  ): { room: ActiveRoom; member: RoomMember } | null {
    const room = this.rooms.get(roomId);
    if (!room) return null;
    const member = room.members.get(socketId);
    if (!member) return null;

    room.members.delete(socketId);

    // Clear screen share if this member was sharing
    if (room.playback.media?.sourceType === 'screenshare' && room.playback.media.mediaId === socketId) {
      room.playback = {
        media: null,
        status: 'paused',
        position: 0,
        playbackRate: 1,
        updatedAt: Date.now(),
        updatedBy: null
      };
      this.persistRoom(room);
    }

    // If room became empty, pause playback cleanly at authoritative position so next joiner resumes right where left off
    if (room.members.size === 0) {
      if (room.playback.status === 'playing') {
        room.playback = {
          ...room.playback,
          position: computeAuthoritativePosition(room.playback),
          status: 'paused',
          updatedAt: Date.now()
        };
        this.persistRoom(room);
      }
      return { room, member };
    }

    // If the host disconnected and no other socket with same hostToken is connected, schedule graceful transfer
    const hostStillPresent = Array.from(room.members.values()).some((m) => m.clientToken === room.hostToken);
    if (!hostStillPresent && !room.hostTransferTimer) {
      room.hostTransferTimer = setTimeout(() => {
        room.hostTransferTimer = null;
        const stillAbsent = !Array.from(room.members.values()).some((m) => m.clientToken === room.hostToken);
        if (!stillAbsent || room.members.size === 0) return;

        const candidates = Array.from(room.members.values()).sort((a, b) => {
          if (a.role === 'mod' && b.role !== 'mod') return -1;
          if (b.role === 'mod' && a.role !== 'mod') return 1;
          return a.joinedAt - b.joinedAt;
        });

        const nextHost = candidates[0];
        if (nextHost) {
          room.hostToken = nextHost.clientToken;
          room.modTokens.delete(nextHost.clientToken);
          for (const m of room.members.values()) {
            m.role = m.clientToken === room.hostToken ? 'host' : room.modTokens.has(m.clientToken) ? 'mod' : 'member';
          }
          this.persistRoom(room);
          onHostTransferred?.(room, nextHost);
        }
      }, HOST_GRACE_MS);
    }

    return { room, member };
  }

  canControlPlayback(room: ActiveRoom, member: RoomMember): boolean {
    if (room.settings.controlMode === 'everyone') return true;
    return member.role === 'host' || member.role === 'mod';
  }

  canModerate(member: RoomMember): boolean {
    return member.role === 'host' || member.role === 'mod';
  }

  applyPlaybackCommand(
    room: ActiveRoom,
    member: RoomMember,
    cmd: SyncCommandPayload
  ): { ok: boolean; playback?: PlaybackState; autoAdvanced?: boolean; error?: string } {
    if (!this.canControlPlayback(room, member)) {
      return { ok: false, error: 'NO_PERMISSION' };
    }

    const now = Date.now();
    const safePosition = Number.isFinite(cmd.position) && cmd.position >= 0 ? cmd.position : 0;
    const safeRate =
      cmd.playbackRate && Number.isFinite(cmd.playbackRate)
        ? Math.min(2, Math.max(0.25, cmd.playbackRate))
        : room.playback.playbackRate;

    if (cmd.action === 'ended') {
      const advanced = this.advanceToNext(room, member.username);
      if (advanced) {
        return { ok: true, playback: room.playback, autoAdvanced: true };
      }
      room.playback = {
        ...room.playback,
        status: 'ended',
        position: safePosition,
        updatedAt: now,
        updatedBy: member.username
      };
      this.persistRoom(room);
      return { ok: true, playback: room.playback };
    }

    if (cmd.action === 'play') {
      room.playback = {
        ...room.playback,
        status: 'playing',
        position: safePosition,
        playbackRate: safeRate,
        updatedAt: now,
        updatedBy: member.username
      };
    } else if (cmd.action === 'pause') {
      room.playback = {
        ...room.playback,
        status: 'paused',
        position: safePosition,
        playbackRate: safeRate,
        updatedAt: now,
        updatedBy: member.username
      };
    } else if (cmd.action === 'seek') {
      room.playback = {
        ...room.playback,
        position: safePosition,
        updatedAt: now,
        updatedBy: member.username
      };
    } else if (cmd.action === 'rate') {
      const currentPos = computeAuthoritativePosition(room.playback, now);
      room.playback = {
        ...room.playback,
        position: currentPos,
        playbackRate: safeRate,
        updatedAt: now,
        updatedBy: member.username
      };
    }

    this.persistRoom(room);
    return { ok: true, playback: room.playback };
  }

  loadMedia(
    room: ActiveRoom,
    member: RoomMember,
    item: MediaItem,
    autoplay = true
  ): { ok: boolean; playback?: PlaybackState; error?: string } {
    if (!this.canControlPlayback(room, member)) {
      return { ok: false, error: 'NO_PERMISSION' };
    }

    if (room.playback.media && room.playback.media.sourceType !== 'screenshare') {
      this.pushHistory(room, room.playback.media);
    }

    room.playback = {
      media: item,
      status: autoplay ? 'playing' : 'paused',
      position: 0,
      playbackRate: 1,
      updatedAt: Date.now(),
      updatedBy: member.username
    };

    this.persistRoom(room);
    return { ok: true, playback: room.playback };
  }

  addToPlaylist(room: ActiveRoom, member: RoomMember, item: MediaItem): { autoLoaded: boolean } {
    if (!room.playback.media) {
      room.playback = {
        media: item,
        status: 'playing',
        position: 0,
        playbackRate: 1,
        updatedAt: Date.now(),
        updatedBy: member.username
      };
      this.persistRoom(room);
      return { autoLoaded: true };
    }

    room.playlist.push(item);
    this.db.replacePlaylist(room.roomId, room.playlist);
    return { autoLoaded: false };
  }

  removeFromPlaylist(room: ActiveRoom, member: RoomMember, itemId: string): boolean {
    if (!this.canControlPlayback(room, member)) return false;
    const before = room.playlist.length;
    room.playlist = room.playlist.filter((i) => i.id !== itemId);
    if (room.playlist.length !== before) {
      this.db.replacePlaylist(room.roomId, room.playlist);
      return true;
    }
    return false;
  }

  reorderPlaylist(room: ActiveRoom, member: RoomMember, orderedIds: string[]): boolean {
    if (!this.canControlPlayback(room, member)) return false;
    const byId = new Map(room.playlist.map((item) => [item.id, item]));
    const reordered: MediaItem[] = [];
    for (const id of orderedIds) {
      const found = byId.get(id);
      if (found) {
        reordered.push(found);
        byId.delete(id);
      }
    }
    for (const leftover of byId.values()) {
      reordered.push(leftover);
    }
    room.playlist = reordered;
    this.db.replacePlaylist(room.roomId, room.playlist);
    return true;
  }

  playPlaylistItem(room: ActiveRoom, member: RoomMember, itemId: string): boolean {
    if (!this.canControlPlayback(room, member)) return false;
    const idx = room.playlist.findIndex((i) => i.id === itemId);
    if (idx === -1) return false;
    const [selected] = room.playlist.splice(idx, 1);
    if (room.playback.media && room.playback.media.sourceType !== 'screenshare') {
      this.pushHistory(room, room.playback.media);
    }
    room.playback = {
      media: selected,
      status: 'playing',
      position: 0,
      playbackRate: 1,
      updatedAt: Date.now(),
      updatedBy: member.username
    };
    this.db.replacePlaylist(room.roomId, room.playlist);
    this.persistRoom(room);
    return true;
  }

  advanceToNext(room: ActiveRoom, triggeredBy: string): boolean {
    if (room.settings.loopMode === 'one' && room.playback.media) {
      room.playback = {
        ...room.playback,
        status: 'playing',
        position: 0,
        updatedAt: Date.now(),
        updatedBy: triggeredBy
      };
      this.persistRoom(room);
      return true;
    }

    if (room.playlist.length === 0) {
      return false;
    }

    const current = room.playback.media;
    let nextIdx = 0;
    if (room.settings.shuffle && room.playlist.length > 1) {
      nextIdx = crypto.randomInt(0, room.playlist.length);
    }
    const [nextItem] = room.playlist.splice(nextIdx, 1);

    if (current && current.sourceType !== 'screenshare') {
      this.pushHistory(room, current);
      if (room.settings.loopMode === 'all') {
        room.playlist.push({ ...current, id: `pl_${generateId(8)}` });
      }
    }

    room.playback = {
      media: nextItem,
      status: 'playing',
      position: 0,
      playbackRate: 1,
      updatedAt: Date.now(),
      updatedBy: triggeredBy
    };
    this.db.replacePlaylist(room.roomId, room.playlist);
    this.persistRoom(room);
    return true;
  }

  clearPlaylist(room: ActiveRoom, member: RoomMember): boolean {
    if (!this.canControlPlayback(room, member)) return false;
    room.playlist = [];
    this.db.replacePlaylist(room.roomId, []);
    return true;
  }

  updateSettings(
    room: ActiveRoom,
    member: RoomMember,
    payload: UpdateSettingsPayload
  ): { ok: boolean; error?: string } {
    if (!this.canModerate(member)) {
      return { ok: false, error: 'NO_PERMISSION' };
    }

    if (typeof payload.name === 'string' && payload.name.trim()) {
      room.settings.name = payload.name.trim().slice(0, 60);
    }
    if (payload.controlMode === 'everyone' || payload.controlMode === 'host-only') {
      room.settings.controlMode = payload.controlMode;
    }
    if (typeof payload.locked === 'boolean') {
      room.settings.locked = payload.locked;
    }
    if (payload.loopMode === 'none' || payload.loopMode === 'one' || payload.loopMode === 'all') {
      room.settings.loopMode = payload.loopMode;
    }
    if (typeof payload.shuffle === 'boolean') {
      room.settings.shuffle = payload.shuffle;
    }
    if (payload.password !== undefined) {
      if (member.role !== 'host') {
        return { ok: false, error: 'HOST_ONLY' };
      }
      if (payload.password === null || payload.password.trim() === '') {
        room.passwordHash = null;
        room.settings.hasPassword = false;
      } else {
        room.passwordHash = hashPassword(payload.password.trim());
        room.settings.hasPassword = true;
      }
    }

    this.persistRoom(room);
    return { ok: true };
  }

  setMemberRole(
    room: ActiveRoom,
    actor: RoomMember,
    targetSocketId: string,
    role: Exclude<UserRole, 'host'>
  ): RoomMember | null {
    if (actor.role !== 'host') return null;
    const target = room.members.get(targetSocketId);
    if (!target || target.clientToken === room.hostToken) return null;

    if (role === 'mod') {
      room.modTokens.add(target.clientToken);
    } else {
      room.modTokens.delete(target.clientToken);
    }

    for (const m of room.members.values()) {
      if (m.clientToken === target.clientToken) {
        m.role = role;
      }
    }
    this.persistRoom(room);
    return target;
  }

  transferHost(room: ActiveRoom, actor: RoomMember, targetSocketId: string): RoomMember | null {
    if (actor.role !== 'host') return null;
    const target = room.members.get(targetSocketId);
    if (!target || target.clientToken === actor.clientToken) return null;

    room.hostToken = target.clientToken;
    room.modTokens.delete(target.clientToken);
    room.modTokens.add(actor.clientToken);

    for (const m of room.members.values()) {
      m.role = m.clientToken === room.hostToken ? 'host' : room.modTokens.has(m.clientToken) ? 'mod' : 'member';
    }
    this.persistRoom(room);
    return target;
  }

  toggleMute(room: ActiveRoom, actor: RoomMember, targetSocketId: string): RoomMember | null {
    if (!this.canModerate(actor)) return null;
    const target = room.members.get(targetSocketId);
    if (!target || target.role === 'host') return null;
    if (actor.role === 'mod' && target.role === 'mod') return null;

    if (room.mutedTokens.has(target.clientToken)) {
      room.mutedTokens.delete(target.clientToken);
      target.muted = false;
    } else {
      room.mutedTokens.add(target.clientToken);
      target.muted = true;
    }
    return target;
  }

  kickMember(room: ActiveRoom, actor: RoomMember, targetSocketId: string): RoomMember | null {
    if (!this.canModerate(actor)) return null;
    const target = room.members.get(targetSocketId);
    if (!target || target.role === 'host') return null;
    if (actor.role === 'mod' && target.role === 'mod') return null;

    room.kickedTokens.set(target.clientToken, Date.now() + KICK_COOLDOWN_MS);
    return target;
  }

  addUserMessage(
    room: ActiveRoom,
    member: RoomMember,
    content: string,
    replyTo?: ChatReplyRef
  ): { ok: true; message: ChatMessage } | { ok: false; error: string } {
    if (member.muted) return { ok: false, error: 'MUTED' };
    const clean = content.trim().slice(0, 600);
    if (!clean) return { ok: false, error: 'EMPTY' };

    const message: ChatMessage = {
      id: `msg_${Date.now()}_${generateId(6)}`,
      roomId: room.roomId,
      type: 'user',
      senderName: member.username,
      senderToken: member.clientToken,
      senderAvatar: member.avatar,
      senderColor: member.color,
      senderRole: member.role,
      content: clean,
      replyTo: replyTo
        ? {
            id: replyTo.id,
            senderName: replyTo.senderName.slice(0, 24),
            content: replyTo.content.slice(0, 140)
          }
        : undefined,
      timestamp: Date.now()
    };

    room.messages.push(message);
    if (room.messages.length > 120) room.messages.shift();
    this.db.addChatMessage(message);
    return { ok: true, message };
  }

  addSystemMessage(room: ActiveRoom, content: string): ChatMessage {
    const message: ChatMessage = {
      id: `sys_${Date.now()}_${generateId(5)}`,
      roomId: room.roomId,
      type: 'system',
      senderName: 'FenoW2G',
      content,
      timestamp: Date.now()
    };
    room.messages.push(message);
    if (room.messages.length > 120) room.messages.shift();
    return message;
  }

  createReaction(member: RoomMember, emoji: string): FloatingReaction | null {
    const clean = emoji.trim().slice(0, 8);
    if (!clean) return null;
    return {
      id: `rx_${Date.now()}_${generateId(5)}`,
      emoji: clean,
      senderName: member.username,
      x: 12 + crypto.randomInt(0, 76),
      timestamp: Date.now()
    };
  }

  createPoll(room: ActiveRoom, member: RoomMember, question: string, options: string[]): RoomPoll | null {
    const q = question.trim().slice(0, 140);
    const cleanOptions = options
      .map((o) => o.trim().slice(0, 60))
      .filter(Boolean)
      .slice(0, 6);
    if (!q || cleanOptions.length < 2) return null;

    const poll: RoomPoll = {
      id: `poll_${generateId(8)}`,
      question: q,
      options: cleanOptions.map((label, idx) => ({
        id: `opt_${idx}_${generateId(4)}`,
        label,
        voterTokens: []
      })),
      createdBy: member.username,
      createdAt: Date.now(),
      closed: false
    };

    room.activePoll = poll;
    return poll;
  }

  votePoll(room: ActiveRoom, member: RoomMember, pollId: string, optionId: string): RoomPoll | null {
    const poll = room.activePoll;
    if (!poll || poll.id !== pollId || poll.closed) return null;
    const option = poll.options.find((o) => o.id === optionId);
    if (!option) return null;

    for (const opt of poll.options) {
      opt.voterTokens = opt.voterTokens.filter((t) => t !== member.clientToken);
    }
    option.voterTokens.push(member.clientToken);
    return poll;
  }

  closePoll(room: ActiveRoom, member: RoomMember, pollId: string): RoomPoll | null {
    const poll = room.activePoll;
    if (!poll || poll.id !== pollId) return null;
    if (!this.canModerate(member) && poll.createdBy !== member.username) return null;
    poll.closed = true;
    return poll;
  }

  updateVoiceState(room: ActiveRoom, socketId: string, patch: Partial<VoiceState>): RoomMember | null {
    const member = room.members.get(socketId);
    if (!member) return null;
    member.voiceState = {
      ...member.voiceState,
      ...patch
    };
    return member;
  }

  updateProfile(room: ActiveRoom, socketId: string, profile: { username: string; avatar: string; color: string }): RoomMember | null {
    const member = room.members.get(socketId);
    if (!member) return null;
    member.username = profile.username.trim().slice(0, 24) || member.username;
    member.avatar = profile.avatar.trim().slice(0, 4) || member.avatar;
    if (/^#[0-9a-fA-F]{6}$/.test(profile.color)) {
      member.color = profile.color;
    }
    return member;
  }

  buildSnapshot(room: ActiveRoom, selfSocketId: string): RoomSnapshot {
    const now = Date.now();
    const livePlayback: PlaybackState = {
      ...room.playback,
      position: computeAuthoritativePosition(room.playback, now),
      updatedAt: now
    };
    return {
      roomId: room.roomId,
      settings: { ...room.settings },
      playback: livePlayback,
      members: Array.from(room.members.values()),
      playlist: [...room.playlist],
      history: [...room.history],
      messages: [...room.messages],
      activePoll: room.activePoll,
      serverTime: now,
      selfSocketId
    };
  }

  private pushHistory(room: ActiveRoom, item: MediaItem): void {
    room.history = [item, ...room.history.filter((h) => h.url !== item.url)].slice(0, 30);
    this.db.addHistoryItem(room.roomId, item);
  }

  private persistRoom(room: ActiveRoom): void {
    this.db.upsertRoom({
      roomId: room.roomId,
      hostToken: room.hostToken,
      modTokens: Array.from(room.modTokens),
      settings: room.settings,
      passwordHash: room.passwordHash,
      playback: room.playback,
      updatedAt: Date.now()
    });
  }

  dispose(): void {
    for (const room of this.rooms.values()) {
      if (room.hostTransferTimer) {
        clearTimeout(room.hostTransferTimer);
      }
    }
  }
}
