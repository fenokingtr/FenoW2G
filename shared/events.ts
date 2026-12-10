import type {
  ChatMessage,
  ChatReplyRef,
  ControlMode,
  FloatingReaction,
  LoopMode,
  MediaItem,
  PlaybackState,
  RoomMember,
  RoomPoll,
  RoomSettings,
  RoomSnapshot,
  UserProfilePayload,
  UserRole,
  VoiceState,
  WebRtcSignalPayload
} from './types.js';

export interface JoinRoomPayload {
  roomId: string;
  password?: string;
  profile: UserProfilePayload;
}

export interface JoinRoomAck {
  ok: boolean;
  error?: 'ROOM_LOCKED' | 'PASSWORD_REQUIRED' | 'INVALID_PASSWORD' | 'BANNED' | 'INVALID_ROOM' | 'RATE_LIMITED';
  snapshot?: RoomSnapshot;
}

export interface SyncCommandPayload {
  action: 'play' | 'pause' | 'seek' | 'rate' | 'ended';
  position: number;
  playbackRate?: number;
}

export interface UpdateSettingsPayload {
  name?: string;
  controlMode?: ControlMode;
  locked?: boolean;
  password?: string | null; // null clears password
  loopMode?: LoopMode;
  shuffle?: boolean;
}

export interface ServerToClientEvents {
  'room:snapshot': (snapshot: RoomSnapshot) => void;
  'room:settings': (settings: RoomSettings) => void;
  'room:members': (members: RoomMember[]) => void;
  'room:kicked': (reason: string) => void;
  'room:error': (payload: { code: string; message: string }) => void;

  'playback:state': (playback: PlaybackState, serverTime: number) => void;
  'playlist:updated': (playlist: MediaItem[], history: MediaItem[]) => void;

  'chat:message': (message: ChatMessage) => void;
  'chat:typing': (payload: { socketId: string; username: string; isTyping: boolean }) => void;

  'reaction:burst': (reaction: FloatingReaction) => void;
  'poll:updated': (poll: RoomPoll | null) => void;

  'webrtc:signal': (payload: WebRtcSignalPayload) => void;
  'webrtc:screen-started': (payload: { sharerSocketId: string; sharerName: string; title: string }) => void;
  'webrtc:screen-stopped': (payload: { sharerSocketId: string }) => void;
}

export interface ClientToServerEvents {
  'room:join': (payload: JoinRoomPayload, ack: (res: JoinRoomAck) => void) => void;
  'room:profile': (payload: { username: string; avatar: string; color: string }) => void;
  'room:settings': (payload: UpdateSettingsPayload, ack?: (res: { ok: boolean; error?: string }) => void) => void;
  'room:resync': () => void;

  'time:ping': (clientSentAt: number, ack: (payload: { clientSentAt: number; serverTime: number }) => void) => void;

  'playback:command': (payload: SyncCommandPayload) => void;
  'media:load': (payload: {
    url: string;
    title?: string;
    sourceType?: MediaItem['sourceType'];
    resolvedUrl?: string;
    mediaId?: string;
    thumbnail?: string;
    channel?: string;
    duration?: number;
    autoplay?: boolean;
  }, ack?: (res: { ok: boolean; error?: string }) => void) => void;

  'playlist:add': (payload: {
    url: string;
    title?: string;
    sourceType?: MediaItem['sourceType'];
    resolvedUrl?: string;
    mediaId?: string;
    thumbnail?: string;
    channel?: string;
    duration?: number;
  }, ack?: (res: { ok: boolean; error?: string }) => void) => void;
  'playlist:remove': (itemId: string) => void;
  'playlist:reorder': (orderedIds: string[]) => void;
  'playlist:play-item': (itemId: string) => void;
  'playlist:next': () => void;
  'playlist:clear': () => void;

  'mod:set-role': (payload: { targetSocketId: string; role: Exclude<UserRole, 'host'> }) => void;
  'mod:transfer-host': (targetSocketId: string) => void;
  'mod:toggle-mute': (targetSocketId: string) => void;
  'mod:kick': (targetSocketId: string) => void;

  'chat:send': (payload: { content: string; replyTo?: ChatReplyRef }, ack?: (res: { ok: boolean; error?: string }) => void) => void;
  'chat:typing': (isTyping: boolean) => void;

  'reaction:send': (emoji: string) => void;

  'poll:create': (payload: { question: string; options: string[] }) => void;
  'poll:vote': (payload: { pollId: string; optionId: string }) => void;
  'poll:close': (pollId: string) => void;

  'webrtc:voice-state': (state: Partial<VoiceState>) => void;
  'webrtc:signal': (payload: WebRtcSignalPayload) => void;
  'webrtc:screen-start': (title: string) => void;
  'webrtc:screen-stop': () => void;
}
