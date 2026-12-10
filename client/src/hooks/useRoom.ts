import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  ChatMessage,
  ChatReplyRef,
  FloatingReaction,
  MediaItem,
  PlaybackState,
  RoomMember,
  RoomPoll,
  RoomSettings,
  RoomSnapshot,
  UserRole
} from '@shared/types';
import type { JoinRoomAck, SyncCommandPayload, UpdateSettingsPayload } from '@shared/events';
import { createRoomSocket, type TypedClientSocket } from '../lib/socket';
import { recordRecentRoom, toProfilePayload, type LocalProfile } from '../lib/identity';
import { playNotificationChime } from '../lib/sound';
import { useToast } from '../context/ToastContext';

export type JoinStatus = 'connecting' | 'joined' | 'password_required' | 'locked' | 'kicked' | 'error';

export function useRoom(roomId: string, profile: LocalProfile, soundEnabled: boolean) {
  const { pushToast } = useToast();
  const socketRef = useRef<TypedClientSocket | null>(null);
  const passwordRef = useRef<string | undefined>(undefined);
  const profileRef = useRef<LocalProfile>(profile);
  const soundEnabledRef = useRef<boolean>(soundEnabled);

  profileRef.current = profile;
  soundEnabledRef.current = soundEnabled;

  const [joinStatus, setJoinStatus] = useState<JoinStatus>('connecting');
  const [joinError, setJoinError] = useState<string | null>(null);
  const [connected, setConnected] = useState(false);

  const [selfSocketId, setSelfSocketId] = useState<string>('');
  const [settings, setSettings] = useState<RoomSettings | null>(null);
  const [playback, setPlayback] = useState<PlaybackState | null>(null);
  const [members, setMembers] = useState<RoomMember[]>([]);
  const [playlist, setPlaylist] = useState<MediaItem[]>([]);
  const [history, setHistory] = useState<MediaItem[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [activePoll, setActivePoll] = useState<RoomPoll | null>(null);
  const [reactions, setReactions] = useState<FloatingReaction[]>([]);
  const [typingUsers, setTypingUsers] = useState<Record<string, string>>({});

  // Clock calibration metrics
  const [rttMs, setRttMs] = useState<number>(0);
  const [clockOffsetMs, setClockOffsetMs] = useState<number>(0);

  const applySnapshot = useCallback((snapshot: RoomSnapshot) => {
    setSelfSocketId(snapshot.selfSocketId);
    setSettings(snapshot.settings);
    setPlayback(snapshot.playback);
    setMembers(snapshot.members);
    setPlaylist(snapshot.playlist);
    setHistory(snapshot.history);
    setMessages(snapshot.messages);
    setActivePoll(snapshot.activePoll);
    setClockOffsetMs(snapshot.serverTime - Date.now());
    setJoinStatus('joined');
    setJoinError(null);
    recordRecentRoom(snapshot.roomId, snapshot.settings.name);
  }, []);

  const attemptJoin = useCallback(
    (password?: string) => {
      const socket = socketRef.current;
      if (!socket) return;
      if (password !== undefined) {
        passwordRef.current = password;
      }
      setJoinError(null);
      socket.emit(
        'room:join',
        {
          roomId,
          password: passwordRef.current,
          profile: toProfilePayload(profileRef.current)
        },
        (ack: JoinRoomAck) => {
          if (ack.ok && ack.snapshot) {
            applySnapshot(ack.snapshot);
            return;
          }
          if (ack.error === 'PASSWORD_REQUIRED' || ack.error === 'INVALID_PASSWORD') {
            setJoinStatus('password_required');
            setJoinError(ack.error === 'INVALID_PASSWORD' ? 'INVALID_PASSWORD' : null);
          } else if (ack.error === 'ROOM_LOCKED') {
            setJoinStatus('locked');
          } else if (ack.error === 'BANNED') {
            setJoinStatus('kicked');
          } else {
            setJoinStatus('error');
            setJoinError(ack.error || 'UNKNOWN');
          }
        }
      );
    },
    [roomId, applySnapshot]
  );

  useEffect(() => {
    const socket = createRoomSocket();
    socketRef.current = socket;

    const measureClock = () => {
      if (!socket.connected) return;
      const sentAt = Date.now();
      socket.emit('time:ping', sentAt, ({ clientSentAt, serverTime }) => {
        const now = Date.now();
        const rtt = Math.max(0, now - clientSentAt);
        const estimatedServerNow = serverTime + rtt / 2;
        setRttMs(rtt);
        setClockOffsetMs(Math.round(estimatedServerNow - now));
      });
    };

    socket.on('connect', () => {
      setConnected(true);
      setSelfSocketId(socket.id || '');
      attemptJoin();
      measureClock();
    });

    socket.on('disconnect', () => {
      setConnected(false);
    });

    socket.on('room:snapshot', (snap) => {
      applySnapshot(snap);
    });

    socket.on('room:settings', (nextSettings) => {
      setSettings(nextSettings);
      recordRecentRoom(roomId, nextSettings.name);
    });

    socket.on('room:members', (nextMembers) => {
      setMembers(nextMembers);
    });

    socket.on('room:kicked', (reason) => {
      setJoinStatus('kicked');
      setJoinError(reason);
      pushToast(reason, 'error');
    });

    socket.on('room:error', ({ message }) => {
      pushToast(message, 'error');
    });

    socket.on('playback:state', (nextPlayback, serverTime) => {
      setPlayback(nextPlayback);
      setClockOffsetMs((prev) => Math.round(prev * 0.6 + (serverTime - Date.now()) * 0.4));
    });

    socket.on('playlist:updated', (nextPlaylist, nextHistory) => {
      setPlaylist(nextPlaylist);
      setHistory(nextHistory);
    });

    socket.on('chat:message', (msg) => {
      setMessages((prev) => {
        if (prev.some((m) => m.id === msg.id)) return prev;
        return [...prev.slice(-149), msg];
      });
      if (
        soundEnabledRef.current &&
        msg.type === 'user' &&
        msg.senderToken !== profileRef.current.clientToken
      ) {
        playNotificationChime();
      }
    });

    socket.on('chat:typing', ({ socketId, username, isTyping }) => {
      setTypingUsers((prev) => {
        const next = { ...prev };
        if (isTyping) next[socketId] = username;
        else delete next[socketId];
        return next;
      });
    });

    socket.on('reaction:burst', (reaction) => {
      setReactions((prev) => [...prev.slice(-18), reaction]);
      setTimeout(() => {
        setReactions((prev) => prev.filter((r) => r.id !== reaction.id));
      }, 2600);
    });

    socket.on('poll:updated', (poll) => {
      setActivePoll(poll);
    });

    const pingInterval = setInterval(measureClock, 15000);

    return () => {
      clearInterval(pingInterval);
      socket.disconnect();
      socketRef.current = null;
    };
  }, [roomId, attemptJoin, applySnapshot, pushToast]);

  // Push profile updates live when user edits profile while inside room
  useEffect(() => {
    if (joinStatus === 'joined' && socketRef.current?.connected) {
      socketRef.current.emit('room:profile', {
        username: profile.username,
        avatar: profile.avatar,
        color: profile.color
      });
    }
  }, [joinStatus, profile.username, profile.avatar, profile.color]);

  const selfMember = members.find((m) => m.socketId === selfSocketId) || null;
  const canControl = Boolean(
    selfMember &&
      settings &&
      (settings.controlMode === 'everyone' || selfMember.role === 'host' || selfMember.role === 'mod')
  );
  const canModerate = Boolean(selfMember && (selfMember.role === 'host' || selfMember.role === 'mod'));
  const isHost = Boolean(selfMember && selfMember.role === 'host');

  // Action dispatchers
  const sendPlaybackCommand = useCallback((cmd: SyncCommandPayload) => {
    socketRef.current?.emit('playback:command', cmd);
  }, []);

  const loadMedia = useCallback(
    (payload: Parameters<TypedClientSocket['emit']>[1], onDone?: (res: { ok: boolean; error?: string }) => void) => {
      socketRef.current?.emit('media:load', payload as never, (res) => {
        onDone?.(res);
      });
    },
    []
  );

  const addToPlaylist = useCallback(
    (payload: Parameters<TypedClientSocket['emit']>[1], onDone?: (res: { ok: boolean; error?: string }) => void) => {
      socketRef.current?.emit('playlist:add', payload as never, (res) => {
        onDone?.(res);
      });
    },
    []
  );

  const removeFromPlaylist = useCallback((itemId: string) => {
    socketRef.current?.emit('playlist:remove', itemId);
  }, []);

  const reorderPlaylist = useCallback((orderedIds: string[]) => {
    socketRef.current?.emit('playlist:reorder', orderedIds);
  }, []);

  const playPlaylistItem = useCallback((itemId: string) => {
    socketRef.current?.emit('playlist:play-item', itemId);
  }, []);

  const nextTrack = useCallback(() => {
    socketRef.current?.emit('playlist:next');
  }, []);

  const clearPlaylist = useCallback(() => {
    socketRef.current?.emit('playlist:clear');
  }, []);

  const updateRoomSettings = useCallback(
    (patch: UpdateSettingsPayload, onDone?: (res: { ok: boolean; error?: string }) => void) => {
      socketRef.current?.emit('room:settings', patch, (res) => onDone?.(res));
    },
    []
  );

  const resyncNow = useCallback(() => {
    socketRef.current?.emit('room:resync');
  }, []);

  const sendChat = useCallback((content: string, replyTo?: ChatReplyRef) => {
    socketRef.current?.emit('chat:send', { content, replyTo });
  }, []);

  const sendTyping = useCallback((isTyping: boolean) => {
    socketRef.current?.emit('chat:typing', isTyping);
  }, []);

  const sendReaction = useCallback((emoji: string) => {
    socketRef.current?.emit('reaction:send', emoji);
  }, []);

  const createPoll = useCallback((question: string, options: string[]) => {
    socketRef.current?.emit('poll:create', { question, options });
  }, []);

  const votePoll = useCallback((pollId: string, optionId: string) => {
    socketRef.current?.emit('poll:vote', { pollId, optionId });
  }, []);

  const closePoll = useCallback((pollId: string) => {
    socketRef.current?.emit('poll:close', pollId);
  }, []);

  const setMemberRole = useCallback((targetSocketId: string, role: Exclude<UserRole, 'host'>) => {
    socketRef.current?.emit('mod:set-role', { targetSocketId, role });
  }, []);

  const transferHost = useCallback((targetSocketId: string) => {
    socketRef.current?.emit('mod:transfer-host', targetSocketId);
  }, []);

  const toggleMute = useCallback((targetSocketId: string) => {
    socketRef.current?.emit('mod:toggle-mute', targetSocketId);
  }, []);

  const kickMember = useCallback((targetSocketId: string) => {
    socketRef.current?.emit('mod:kick', targetSocketId);
  }, []);

  return {
    socketRef,
    joinStatus,
    joinError,
    connected,
    selfSocketId,
    selfMember,
    canControl,
    canModerate,
    isHost,
    settings,
    playback,
    members,
    playlist,
    history,
    messages,
    activePoll,
    reactions,
    typingUsers,
    rttMs,
    clockOffsetMs,
    attemptJoin,
    sendPlaybackCommand,
    loadMedia,
    addToPlaylist,
    removeFromPlaylist,
    reorderPlaylist,
    playPlaylistItem,
    nextTrack,
    clearPlaylist,
    updateRoomSettings,
    resyncNow,
    sendChat,
    sendTyping,
    sendReaction,
    createPoll,
    votePoll,
    closePoll,
    setMemberRole,
    transferHost,
    toggleMute,
    kickMember
  };
}
