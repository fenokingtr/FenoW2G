import type { Server, Socket } from 'socket.io';
import { z } from 'zod';
import type { ClientToServerEvents, ServerToClientEvents } from '../../shared/events.js';
import type { MediaItem } from '../../shared/types.js';
import { extractBrowserInfoFromHeader } from '../middleware/security.js';
import { parseKnownMediaUrl, resolveMediaUrl } from '../services/mediaResolver.js';
import { computeAuthoritativePosition, generateId, type RoomManager } from '../services/roomManager.js';

type TypedIO = Server<ClientToServerEvents, ServerToClientEvents>;
type TypedSocket = Socket<ClientToServerEvents, ServerToClientEvents>;

const joinSchema = z.object({
  roomId: z.string().min(4).max(32),
  password: z.string().max(64).optional(),
  profile: z.object({
    clientToken: z.string().min(6).max(80),
    username: z.string().min(1).max(24),
    avatar: z.string().min(1).max(4),
    color: z.string().min(4).max(16),
    browserInfo: z
      .object({
        browser: z.string().max(40).optional(),
        version: z.string().max(32).optional(),
        os: z.string().max(40).optional(),
        platform: z.string().max(40).optional(),
        isMobile: z.boolean().optional()
      })
      .optional()
  })
});

const syncCommandSchema = z.object({
  action: z.enum(['play', 'pause', 'seek', 'rate', 'ended']),
  position: z.number().min(0).max(86400 * 7),
  playbackRate: z.number().min(0.25).max(2).optional()
});

const mediaPayloadSchema = z.object({
  url: z.string().min(1).max(2048),
  title: z.string().max(200).optional(),
  sourceType: z
    .enum(['youtube', 'direct', 'hls', 'vimeo', 'dailymotion', 'twitch', 'kick', 'iframe', 'local', 'screenshare'])
    .optional(),
  resolvedUrl: z.string().max(2048).optional(),
  mediaId: z.string().max(120).optional(),
  thumbnail: z.string().max(2048).optional(),
  channel: z.string().max(120).optional(),
  duration: z.number().min(0).optional(),
  autoplay: z.boolean().optional()
});

const chatSendSchema = z.object({
  content: z.string().min(1).max(600),
  replyTo: z
    .object({
      id: z.string().max(64),
      senderName: z.string().max(32),
      content: z.string().max(160)
    })
    .optional()
});

const pollCreateSchema = z.object({
  question: z.string().min(2).max(140),
  options: z.array(z.string().min(1).max(60)).min(2).max(6)
});

class SimpleRateGate {
  private timestamps = new Map<string, number[]>();

  allow(key: string, maxCalls: number, windowMs: number): boolean {
    const now = Date.now();
    const list = (this.timestamps.get(key) || []).filter((t) => now - t < windowMs);
    if (list.length >= maxCalls) {
      this.timestamps.set(key, list);
      return false;
    }
    list.push(now);
    this.timestamps.set(key, list);
    return true;
  }
}

export function registerSocketHandlers(io: TypedIO, roomManager: RoomManager): void {
  io.on('connection', (socket: TypedSocket) => {
    let currentRoomId: string | null = null;
    const rateGate = new SimpleRateGate();

    const getContext = () => {
      if (!currentRoomId) return null;
      const room = roomManager.getOrLoadRoom(currentRoomId, false);
      if (!room) return null;
      const member = room.members.get(socket.id);
      if (!member) return null;
      return { room, member };
    };

    const emitPlayback = (roomId: string, playback: ReturnType<RoomManager['buildSnapshot']>['playback']) => {
      const now = Date.now();
      io.to(roomId).emit(
        'playback:state',
        {
          ...playback,
          position: computeAuthoritativePosition(playback, now),
          updatedAt: now
        },
        now
      );
    };

    // Precise RTT / clock offset ping
    socket.on('time:ping', (clientSentAt, ack) => {
      if (typeof ack === 'function') {
        ack({ clientSentAt, serverTime: Date.now() });
      }
    });

    socket.on('room:join', (rawPayload, ack) => {
      const parsed = joinSchema.safeParse(rawPayload);
      if (!parsed.success) {
        ack?.({ ok: false, error: 'INVALID_ROOM' });
        return;
      }

      const { roomId, password, profile } = parsed.data;
      // Leave previous room if re-joining another
      if (currentRoomId && currentRoomId !== roomId) {
        const left = roomManager.leaveRoom(currentRoomId, socket.id);
        socket.leave(currentRoomId);
        if (left) {
          io.to(currentRoomId).emit('room:members', Array.from(left.room.members.values()));
        }
      }

      const headerInfo = extractBrowserInfoFromHeader(socket.handshake.headers['user-agent']);
      const browserInfo = {
        browser: profile.browserInfo?.browser || headerInfo.browser,
        version: profile.browserInfo?.version || headerInfo.version,
        os: profile.browserInfo?.os || headerInfo.os,
        platform: profile.browserInfo?.platform || headerInfo.platform,
        isMobile: profile.browserInfo?.isMobile ?? headerInfo.isMobile
      };

      const result = roomManager.joinRoom({
        roomId,
        socketId: socket.id,
        clientToken: profile.clientToken,
        username: profile.username,
        avatar: profile.avatar,
        color: profile.color,
        browserInfo,
        password
      });

      if (!result.ok) {
        ack?.({ ok: false, error: result.error });
        return;
      }

      currentRoomId = roomId;
      socket.join(roomId);
      ack?.({ ok: true, snapshot: result.snapshot });

      // Notify everyone in room about updated member list
      io.to(roomId).emit('room:members', Array.from(result.room.members.values()));

      const sysMsg = roomManager.addSystemMessage(result.room, `${result.member.username} odaya katıldı`);
      socket.to(roomId).emit('chat:message', sysMsg);
    });

    socket.on('room:resync', () => {
      const ctx = getContext();
      if (!ctx) return;
      const snapshot = roomManager.buildSnapshot(ctx.room, socket.id);
      socket.emit('room:snapshot', snapshot);
    });

    socket.on('room:profile', (payload) => {
      const ctx = getContext();
      if (!ctx || !payload?.username) return;
      roomManager.updateProfile(ctx.room, socket.id, payload);
      io.to(ctx.room.roomId).emit('room:members', Array.from(ctx.room.members.values()));
    });

    socket.on('room:settings', (payload, ack) => {
      const ctx = getContext();
      if (!ctx) {
        ack?.({ ok: false, error: 'NOT_IN_ROOM' });
        return;
      }
      const res = roomManager.updateSettings(ctx.room, ctx.member, payload);
      if (!res.ok) {
        ack?.(res);
        return;
      }
      io.to(ctx.room.roomId).emit('room:settings', ctx.room.settings);
      ack?.({ ok: true });
    });

    socket.on('playback:command', (rawCmd) => {
      const ctx = getContext();
      if (!ctx) return;
      if (!rateGate.allow('sync', 12, 3000)) return;
      const parsed = syncCommandSchema.safeParse(rawCmd);
      if (!parsed.success) return;

      const res = roomManager.applyPlaybackCommand(ctx.room, ctx.member, parsed.data);
      if (!res.ok) {
        socket.emit('room:error', { code: res.error || 'NO_PERMISSION', message: 'Oynatma kontrol yetkiniz yok.' });
        // Resync client back to authoritative state
        socket.emit('playback:state', ctx.room.playback, Date.now());
        return;
      }

      if (res.playback) {
        emitPlayback(ctx.room.roomId, res.playback);
      }
      if (res.autoAdvanced) {
        io.to(ctx.room.roomId).emit('playlist:updated', ctx.room.playlist, ctx.room.history);
      }
    });

    const buildMediaItem = async (
      raw: z.infer<typeof mediaPayloadSchema>,
      username: string,
      clientToken: string
    ): Promise<MediaItem> => {
      if (raw.sourceType === 'local' || raw.sourceType === 'screenshare') {
        return {
          id: `media_${generateId(8)}`,
          url: raw.url,
          resolvedUrl: raw.resolvedUrl || raw.url,
          sourceType: raw.sourceType,
          mediaId: raw.mediaId,
          title: raw.title || (raw.sourceType === 'local' ? 'Yerel Video' : 'Ekran Paylaşımı'),
          thumbnail: raw.thumbnail,
          channel: raw.channel,
          duration: raw.duration,
          addedBy: username,
          addedByToken: clientToken,
          addedAt: Date.now()
        };
      }

      let resolved = raw.sourceType && raw.resolvedUrl
        ? {
            url: raw.url,
            resolvedUrl: raw.resolvedUrl,
            sourceType: raw.sourceType,
            mediaId: raw.mediaId,
            title: raw.title || raw.url,
            thumbnail: raw.thumbnail,
            channel: raw.channel,
            duration: raw.duration
          }
        : parseKnownMediaUrl(raw.url);

      if (!resolved) {
        resolved = await resolveMediaUrl(raw.url);
      } else if (resolved.sourceType === 'youtube' && !raw.title) {
        try {
          resolved = await resolveMediaUrl(raw.url);
        } catch {
          // Keep parsed fallback
        }
      }

      return {
        id: `media_${generateId(8)}`,
        url: resolved.url,
        resolvedUrl: resolved.resolvedUrl,
        sourceType: resolved.sourceType,
        mediaId: resolved.mediaId,
        title: raw.title || resolved.title,
        thumbnail: raw.thumbnail || resolved.thumbnail,
        channel: raw.channel || resolved.channel,
        duration: raw.duration || resolved.duration,
        addedBy: username,
        addedByToken: clientToken,
        addedAt: Date.now()
      };
    };

    socket.on('media:load', async (rawPayload, ack) => {
      const ctx = getContext();
      if (!ctx) {
        ack?.({ ok: false, error: 'NOT_IN_ROOM' });
        return;
      }
      if (!roomManager.canControlPlayback(ctx.room, ctx.member)) {
        ack?.({ ok: false, error: 'NO_PERMISSION' });
        return;
      }
      const parsed = mediaPayloadSchema.safeParse(rawPayload);
      if (!parsed.success) {
        ack?.({ ok: false, error: 'INVALID_MEDIA' });
        return;
      }

      try {
        const item = await buildMediaItem(parsed.data, ctx.member.username, ctx.member.clientToken);
        const res = roomManager.loadMedia(ctx.room, ctx.member, item, parsed.data.autoplay ?? true);
        if (!res.ok || !res.playback) {
          ack?.({ ok: false, error: res.error || 'LOAD_FAILED' });
          return;
        }
        emitPlayback(ctx.room.roomId, res.playback);
        io.to(ctx.room.roomId).emit('playlist:updated', ctx.room.playlist, ctx.room.history);
        ack?.({ ok: true });
      } catch (err) {
        ack?.({ ok: false, error: err instanceof Error ? err.message : 'RESOLVE_FAILED' });
      }
    });

    socket.on('playlist:add', async (rawPayload, ack) => {
      const ctx = getContext();
      if (!ctx) {
        ack?.({ ok: false, error: 'NOT_IN_ROOM' });
        return;
      }
      const parsed = mediaPayloadSchema.safeParse(rawPayload);
      if (!parsed.success) {
        ack?.({ ok: false, error: 'INVALID_MEDIA' });
        return;
      }
      if (ctx.room.playlist.length >= 100) {
        ack?.({ ok: false, error: 'PLAYLIST_FULL' });
        return;
      }
      try {
        const item = await buildMediaItem(parsed.data, ctx.member.username, ctx.member.clientToken);
        const { autoLoaded } = roomManager.addToPlaylist(ctx.room, ctx.member, item);
        if (autoLoaded) {
          emitPlayback(ctx.room.roomId, ctx.room.playback);
        }
        io.to(ctx.room.roomId).emit('playlist:updated', ctx.room.playlist, ctx.room.history);
        ack?.({ ok: true });
      } catch (err) {
        ack?.({ ok: false, error: err instanceof Error ? err.message : 'RESOLVE_FAILED' });
      }
    });

    socket.on('playlist:remove', (itemId) => {
      const ctx = getContext();
      if (!ctx || typeof itemId !== 'string') return;
      if (roomManager.removeFromPlaylist(ctx.room, ctx.member, itemId)) {
        io.to(ctx.room.roomId).emit('playlist:updated', ctx.room.playlist, ctx.room.history);
      }
    });

    socket.on('playlist:reorder', (orderedIds) => {
      const ctx = getContext();
      if (!ctx || !Array.isArray(orderedIds)) return;
      if (roomManager.reorderPlaylist(ctx.room, ctx.member, orderedIds.map(String))) {
        io.to(ctx.room.roomId).emit('playlist:updated', ctx.room.playlist, ctx.room.history);
      }
    });

    socket.on('playlist:play-item', (itemId) => {
      const ctx = getContext();
      if (!ctx || typeof itemId !== 'string') return;
      if (roomManager.playPlaylistItem(ctx.room, ctx.member, itemId)) {
        emitPlayback(ctx.room.roomId, ctx.room.playback);
        io.to(ctx.room.roomId).emit('playlist:updated', ctx.room.playlist, ctx.room.history);
      }
    });

    socket.on('playlist:next', () => {
      const ctx = getContext();
      if (!ctx || !roomManager.canControlPlayback(ctx.room, ctx.member)) return;
      if (roomManager.advanceToNext(ctx.room, ctx.member.username)) {
        emitPlayback(ctx.room.roomId, ctx.room.playback);
        io.to(ctx.room.roomId).emit('playlist:updated', ctx.room.playlist, ctx.room.history);
      }
    });

    socket.on('playlist:clear', () => {
      const ctx = getContext();
      if (!ctx) return;
      if (roomManager.clearPlaylist(ctx.room, ctx.member)) {
        io.to(ctx.room.roomId).emit('playlist:updated', ctx.room.playlist, ctx.room.history);
      }
    });

    // Moderation
    socket.on('mod:set-role', ({ targetSocketId, role }) => {
      const ctx = getContext();
      if (!ctx || (role !== 'mod' && role !== 'member')) return;
      const updated = roomManager.setMemberRole(ctx.room, ctx.member, targetSocketId, role);
      if (updated) {
        io.to(ctx.room.roomId).emit('room:members', Array.from(ctx.room.members.values()));
      }
    });

    socket.on('mod:transfer-host', (targetSocketId) => {
      const ctx = getContext();
      if (!ctx) return;
      const newHost = roomManager.transferHost(ctx.room, ctx.member, targetSocketId);
      if (newHost) {
        io.to(ctx.room.roomId).emit('room:members', Array.from(ctx.room.members.values()));
        const sys = roomManager.addSystemMessage(ctx.room, `Oda sahipliği ${newHost.username} kullanıcısına devredildi`);
        io.to(ctx.room.roomId).emit('chat:message', sys);
      }
    });

    socket.on('mod:toggle-mute', (targetSocketId) => {
      const ctx = getContext();
      if (!ctx) return;
      const target = roomManager.toggleMute(ctx.room, ctx.member, targetSocketId);
      if (target) {
        io.to(ctx.room.roomId).emit('room:members', Array.from(ctx.room.members.values()));
      }
    });

    socket.on('mod:kick', (targetSocketId) => {
      const ctx = getContext();
      if (!ctx) return;
      const target = roomManager.kickMember(ctx.room, ctx.member, targetSocketId);
      if (target) {
        io.to(targetSocketId).emit('room:kicked', `${ctx.member.username} tarafından odadan çıkarıldınız.`);
        const targetSocket = io.sockets.sockets.get(targetSocketId);
        targetSocket?.leave(ctx.room.roomId);
        roomManager.leaveRoom(ctx.room.roomId, targetSocketId);
        io.to(ctx.room.roomId).emit('room:members', Array.from(ctx.room.members.values()));
        const sys = roomManager.addSystemMessage(ctx.room, `${target.username} odadan çıkarıldı`);
        io.to(ctx.room.roomId).emit('chat:message', sys);
      }
    });

    // Rich Chat
    socket.on('chat:send', (rawPayload, ack) => {
      const ctx = getContext();
      if (!ctx) {
        ack?.({ ok: false, error: 'NOT_IN_ROOM' });
        return;
      }
      if (!rateGate.allow('chat', 8, 5000)) {
        ack?.({ ok: false, error: 'RATE_LIMITED' });
        return;
      }
      const parsed = chatSendSchema.safeParse(rawPayload);
      if (!parsed.success) {
        ack?.({ ok: false, error: 'INVALID_MESSAGE' });
        return;
      }
      const res = roomManager.addUserMessage(ctx.room, ctx.member, parsed.data.content, parsed.data.replyTo);
      if (!res.ok) {
        ack?.({ ok: false, error: res.error });
        return;
      }
      // Single authoritative broadcast — client never duplicates locally!
      io.to(ctx.room.roomId).emit('chat:message', res.message);
      ack?.({ ok: true });
    });

    socket.on('chat:typing', (isTyping) => {
      const ctx = getContext();
      if (!ctx) return;
      socket.to(ctx.room.roomId).emit('chat:typing', {
        socketId: socket.id,
        username: ctx.member.username,
        isTyping: Boolean(isTyping)
      });
    });

    // Live Floating Reactions
    socket.on('reaction:send', (emoji) => {
      const ctx = getContext();
      if (!ctx || typeof emoji !== 'string') return;
      if (!rateGate.allow('reaction', 6, 3000)) return;
      const burst = roomManager.createReaction(ctx.member, emoji);
      if (burst) {
        io.to(ctx.room.roomId).emit('reaction:burst', burst);
      }
    });

    // Polls
    socket.on('poll:create', (rawPayload) => {
      const ctx = getContext();
      if (!ctx) return;
      const parsed = pollCreateSchema.safeParse(rawPayload);
      if (!parsed.success) return;
      const poll = roomManager.createPoll(ctx.room, ctx.member, parsed.data.question, parsed.data.options);
      if (poll) {
        io.to(ctx.room.roomId).emit('poll:updated', poll);
      }
    });

    socket.on('poll:vote', ({ pollId, optionId }) => {
      const ctx = getContext();
      if (!ctx) return;
      const poll = roomManager.votePoll(ctx.room, ctx.member, pollId, optionId);
      if (poll) {
        io.to(ctx.room.roomId).emit('poll:updated', poll);
      }
    });

    socket.on('poll:close', (pollId) => {
      const ctx = getContext();
      if (!ctx) return;
      const poll = roomManager.closePoll(ctx.room, ctx.member, pollId);
      if (poll) {
        io.to(ctx.room.roomId).emit('poll:updated', poll);
      }
    });

    // Unified WebRTC Signaling (Voice, Video, Screen Share)
    socket.on('webrtc:voice-state', (patch) => {
      const ctx = getContext();
      if (!ctx) return;
      const updated = roomManager.updateVoiceState(ctx.room, socket.id, patch);
      if (updated) {
        io.to(ctx.room.roomId).emit('room:members', Array.from(ctx.room.members.values()));
      }
    });

    socket.on('webrtc:signal', (payload) => {
      const ctx = getContext();
      if (!ctx || !payload?.targetSocketId) return;
      // Only allow signaling to peers in the same room
      if (!ctx.room.members.has(payload.targetSocketId)) return;
      io.to(payload.targetSocketId).emit('webrtc:signal', {
        ...payload,
        fromSocketId: socket.id
      });
    });

    socket.on('webrtc:screen-start', (title) => {
      const ctx = getContext();
      if (!ctx || !roomManager.canControlPlayback(ctx.room, ctx.member)) return;
      const cleanTitle = (typeof title === 'string' && title.trim() ? title.trim() : `${ctx.member.username} — Ekran Paylaşımı`).slice(0, 80);
      roomManager.updateVoiceState(ctx.room, socket.id, { screenSharing: true });
      const item: MediaItem = {
        id: `screen_${generateId(6)}`,
        url: `screenshare://${socket.id}`,
        resolvedUrl: `screenshare://${socket.id}`,
        sourceType: 'screenshare',
        mediaId: socket.id,
        title: cleanTitle,
        addedBy: ctx.member.username,
        addedByToken: ctx.member.clientToken,
        addedAt: Date.now()
      };
      roomManager.loadMedia(ctx.room, ctx.member, item, true);
      emitPlayback(ctx.room.roomId, ctx.room.playback);
      io.to(ctx.room.roomId).emit('room:members', Array.from(ctx.room.members.values()));
      io.to(ctx.room.roomId).emit('webrtc:screen-started', {
        sharerSocketId: socket.id,
        sharerName: ctx.member.username,
        title: cleanTitle
      });
    });

    socket.on('webrtc:screen-stop', () => {
      const ctx = getContext();
      if (!ctx) return;
      roomManager.updateVoiceState(ctx.room, socket.id, { screenSharing: false });
      if (ctx.room.playback.media?.sourceType === 'screenshare' && ctx.room.playback.media.mediaId === socket.id) {
        ctx.room.playback = {
          media: null,
          status: 'paused',
          position: 0,
          playbackRate: 1,
          updatedAt: Date.now(),
          updatedBy: ctx.member.username
        };
        emitPlayback(ctx.room.roomId, ctx.room.playback);
      }
      io.to(ctx.room.roomId).emit('room:members', Array.from(ctx.room.members.values()));
      io.to(ctx.room.roomId).emit('webrtc:screen-stopped', { sharerSocketId: socket.id });
    });

    socket.on('disconnect', () => {
      if (!currentRoomId) return;
      const roomId = currentRoomId;
      const wasSharing = roomManager.getOrLoadRoom(roomId, false)?.members.get(socket.id)?.voiceState.screenSharing;

      const left = roomManager.leaveRoom(roomId, socket.id, (room, newHost) => {
        io.to(room.roomId).emit('room:members', Array.from(room.members.values()));
        const sys = roomManager.addSystemMessage(room, `${newHost.username} yeni oda sahibi oldu`);
        io.to(room.roomId).emit('chat:message', sys);
      });

      if (left) {
        io.to(roomId).emit('room:members', Array.from(left.room.members.values()));
        const sys = roomManager.addSystemMessage(left.room, `${left.member.username} odadan ayrıldı`);
        io.to(roomId).emit('chat:message', sys);
        if (wasSharing) {
          io.to(roomId).emit('webrtc:screen-stopped', { sharerSocketId: socket.id });
          emitPlayback(roomId, left.room.playback);
        }
      }
      currentRoomId = null;
    });
  });
}
