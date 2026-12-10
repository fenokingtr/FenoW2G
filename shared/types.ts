export interface BrowserInfo {
  browser: string;
  version: string;
  os: string;
  platform: string;
  isMobile: boolean;
}

export type UserRole = 'host' | 'mod' | 'member';

export type ControlMode = 'everyone' | 'host-only';

export type LoopMode = 'none' | 'one' | 'all';

export type MediaSourceType =
  | 'youtube'
  | 'direct'
  | 'hls'
  | 'vimeo'
  | 'dailymotion'
  | 'twitch'
  | 'kick'
  | 'iframe'
  | 'local'
  | 'screenshare';

export interface MediaItem {
  id: string;
  url: string;
  resolvedUrl?: string;
  sourceType: MediaSourceType;
  mediaId?: string;
  title: string;
  thumbnail?: string;
  duration?: number;
  channel?: string;
  addedBy: string;
  addedByToken?: string;
  addedAt: number;
}

export interface PlaybackState {
  media: MediaItem | null;
  status: 'playing' | 'paused' | 'ended';
  position: number;
  playbackRate: number;
  updatedAt: number;
  updatedBy: string | null;
}

export interface VoiceState {
  inCall: boolean;
  micOn: boolean;
  camOn: boolean;
  screenSharing: boolean;
}

export interface RoomMember {
  socketId: string;
  clientToken: string;
  username: string;
  avatar: string;
  color: string;
  role: UserRole;
  muted: boolean;
  browserInfo: BrowserInfo;
  joinedAt: number;
  voiceState: VoiceState;
}

export interface RoomSettings {
  name: string;
  controlMode: ControlMode;
  locked: boolean;
  hasPassword: boolean;
  loopMode: LoopMode;
  shuffle: boolean;
}

export interface ChatReplyRef {
  id: string;
  senderName: string;
  content: string;
}

export interface ChatMessage {
  id: string;
  roomId: string;
  type: 'user' | 'system';
  senderName: string;
  senderToken?: string;
  senderAvatar?: string;
  senderColor?: string;
  senderRole?: UserRole;
  content: string;
  replyTo?: ChatReplyRef;
  timestamp: number;
}

export interface PollOption {
  id: string;
  label: string;
  voterTokens: string[];
}

export interface RoomPoll {
  id: string;
  question: string;
  options: PollOption[];
  createdBy: string;
  createdAt: number;
  closed: boolean;
}

export interface FloatingReaction {
  id: string;
  emoji: string;
  senderName: string;
  x: number;
  timestamp: number;
}

export interface RoomSnapshot {
  roomId: string;
  settings: RoomSettings;
  playback: PlaybackState;
  members: RoomMember[];
  playlist: MediaItem[];
  history: MediaItem[];
  messages: ChatMessage[];
  activePoll: RoomPoll | null;
  serverTime: number;
  selfSocketId: string;
}

export interface UserProfilePayload {
  clientToken: string;
  username: string;
  avatar: string;
  color: string;
  browserInfo?: Partial<BrowserInfo>;
}

export interface YouTubeSearchResult {
  id: string;
  url: string;
  title: string;
  channel: string;
  thumbnail: string;
  duration?: string;
}

export interface ResolvedMediaResponse {
  url: string;
  resolvedUrl: string;
  sourceType: MediaSourceType;
  mediaId?: string;
  title: string;
  thumbnail?: string;
  channel?: string;
  duration?: number;
  note?: string;
}

export interface WebRtcSignalPayload {
  targetSocketId: string;
  fromSocketId?: string;
  channel: 'call' | 'screen';
  description?: {
    type: 'offer' | 'answer' | 'pranswer' | 'rollback';
    sdp?: string;
  };
  candidate?: {
    candidate?: string;
    sdpMid?: string | null;
    sdpMLineIndex?: number | null;
    usernameFragment?: string | null;
  };
}

export interface IceServerConfig {
  urls: string | string[];
  username?: string;
  credential?: string;
}
