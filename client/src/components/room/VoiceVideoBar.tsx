import { useEffect, useRef } from 'react';
import {
  Headphones,
  Mic,
  MicOff,
  PhoneOff,
  Radio,
  Video,
  VideoOff,
  Volume2
} from 'lucide-react';
import type { RoomMember } from '@shared/types';
import type { RemotePeerStream } from '../../hooks/useWebRTC';
import { useI18n } from '../../i18n/I18nContext';

interface VoiceVideoBarProps {
  members: RoomMember[];
  selfMember: RoomMember | null;
  inCall: boolean;
  micOn: boolean;
  camOn: boolean;
  pttEnabled: boolean;
  localCallStream: MediaStream | null;
  localSpeaking: boolean;
  remotePeers: Record<string, RemotePeerStream>;
  onJoinCall: (withVideo: boolean) => void;
  onLeaveCall: () => void;
  onToggleMic: () => void;
  onToggleCam: () => void;
  onTogglePtt: () => void;
  onSetPeerVolume: (socketId: string, volume: number) => void;
}

function PeerTile({
  member,
  stream,
  muted,
  volume,
  speaking,
  micOnLabel,
  micOffLabel,
  onVolumeChange
}: {
  member: RoomMember;
  stream: MediaStream | null;
  muted: boolean;
  volume: number;
  speaking: boolean;
  micOnLabel: string;
  micOffLabel: string;
  onVolumeChange?: (vol: number) => void;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const hasVideo = Boolean(stream && stream.getVideoTracks().some((t) => t.enabled && t.readyState === 'live'));

  useEffect(() => {
    if (videoRef.current && hasVideo) {
      videoRef.current.srcObject = stream;
    }
    if (audioRef.current && !muted) {
      audioRef.current.srcObject = stream;
      audioRef.current.volume = volume;
    }
  }, [stream, hasVideo, muted, volume]);

  return (
    <div
      className={`rounded-xl overflow-hidden bg-[var(--bg-base)] border p-2.5 space-y-2 transition ${
        speaking ? 'border-emerald-500 ring-1 ring-emerald-500/40' : 'border-[var(--border-hairline)]'
      }`}
    >
      {hasVideo ? (
        <div className="relative aspect-video rounded-lg overflow-hidden bg-black">
          <video ref={videoRef} autoPlay playsInline muted className="w-full h-full object-cover" />
          <span className="absolute bottom-1.5 left-1.5 px-1.5 py-0.5 rounded bg-black/70 text-[11px] font-semibold text-white">
            {member.username}
          </span>
        </div>
      ) : (
        <div className="flex items-center gap-2.5 py-1">
          <div
            className={`w-10 h-10 rounded-full flex items-center justify-center text-lg shrink-0 ${
              speaking ? 'ring-2 ring-emerald-400' : ''
            }`}
            style={{ backgroundColor: `${member.color}26` }}
          >
            {member.avatar}
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-xs font-bold truncate">{member.username}</div>
            <div className="text-[11px] text-[var(--ink-muted)] flex items-center gap-1">
              {member.voiceState.micOn ? (
                <Mic className="w-3 h-3 text-emerald-400" />
              ) : (
                <MicOff className="w-3 h-3 text-[var(--danger)]" />
              )}
              <span>{member.voiceState.micOn ? micOnLabel : micOffLabel}</span>
            </div>
          </div>
        </div>
      )}

      {!muted && stream && <audio ref={audioRef} autoPlay playsInline className="hidden" />}

      {!muted && onVolumeChange && (
        <div className="flex items-center gap-2 pt-1 border-t border-[var(--border-hairline)]">
          <Volume2 className="w-3.5 h-3.5 text-[var(--ink-muted)] shrink-0" />
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={volume}
            onChange={(e) => onVolumeChange(Number(e.target.value))}
            className="w-full accent-[var(--accent)] h-1"
            aria-label={`Volume for ${member.username}`}
          />
          <span className="font-mono-code text-[10px] text-[var(--ink-muted)] w-7 text-right">
            {Math.round(volume * 100)}%
          </span>
        </div>
      )}
    </div>
  );
}

export function VoiceVideoBar({
  members,
  selfMember,
  inCall,
  micOn,
  camOn,
  pttEnabled,
  localCallStream,
  localSpeaking,
  remotePeers,
  onJoinCall,
  onLeaveCall,
  onToggleMic,
  onToggleCam,
  onTogglePtt,
  onSetPeerVolume
}: VoiceVideoBarProps) {
  const { t } = useI18n();
  const callMembers = members.filter((m) => m.voiceState.inCall);

  return (
    <div className="flex flex-col h-full min-h-0">
      {/* Controls Header */}
      <div className="p-3 border-b border-[var(--border-hairline)] space-y-2">
        {!inCall ? (
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => onJoinCall(false)}
              className="btn-primary py-2 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5"
            >
              <Headphones className="w-3.5 h-3.5" />
              <span>{t('joinCall')}</span>
            </button>
            <button
              type="button"
              onClick={() => onJoinCall(true)}
              className="btn-ghost py-2 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5"
            >
              <Video className="w-3.5 h-3.5 text-[var(--accent)]" />
              <span>{t('joinWithCam')}</span>
            </button>
          </div>
        ) : (
          <div className="space-y-2">
            <div className="grid grid-cols-3 gap-1.5">
              <button
                type="button"
                onClick={onToggleMic}
                className={`py-2 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 border ${
                  micOn
                    ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-400'
                    : 'border-[var(--border-hairline)] bg-[var(--bg-base)] text-[var(--ink-secondary)]'
                }`}
              >
                {micOn ? <Mic className="w-3.5 h-3.5" /> : <MicOff className="w-3.5 h-3.5" />}
                <span>Mic</span>
              </button>

              <button
                type="button"
                onClick={onToggleCam}
                className={`py-2 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 border ${
                  camOn
                    ? 'border-[var(--accent)]/40 bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'border-[var(--border-hairline)] bg-[var(--bg-base)] text-[var(--ink-secondary)]'
                }`}
              >
                {camOn ? <Video className="w-3.5 h-3.5" /> : <VideoOff className="w-3.5 h-3.5" />}
                <span>Cam</span>
              </button>

              <button
                type="button"
                onClick={onLeaveCall}
                className="py-2 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 bg-[var(--danger)] text-white"
              >
                <PhoneOff className="w-3.5 h-3.5" />
                <span>{t('leaveCall')}</span>
              </button>
            </div>

            <button
              type="button"
              onClick={onTogglePtt}
              className={`w-full py-1.5 px-3 rounded-lg text-[11px] font-medium border flex items-center justify-between transition ${
                pttEnabled
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'border-[var(--border-hairline)] text-[var(--ink-secondary)]'
              }`}
            >
              <span className="inline-flex items-center gap-1.5">
                <Radio className="w-3 h-3" />
                {t('pttMode')}
              </span>
              <span>{pttEnabled ? t('pttHint') : 'OFF'}</span>
            </button>
          </div>
        )}
      </div>

      {/* Active Participants */}
      <div className="flex-1 overflow-y-auto p-3 space-y-2.5 min-h-[260px]">
        {callMembers.length === 0 ? (
          <p className="text-xs text-[var(--ink-muted)] text-center py-10 px-4">{t('noPeersInCall')}</p>
        ) : (
          callMembers.map((member) => {
            const isSelf = member.socketId === selfMember?.socketId;
            const peer = remotePeers[member.socketId];
            return (
              <PeerTile
                key={member.socketId}
                member={member}
                stream={isSelf ? localCallStream : peer?.stream || null}
                muted={isSelf}
                volume={peer?.volume ?? 1}
                speaking={isSelf ? localSpeaking : peer?.speaking || false}
                micOnLabel={t('micOn')}
                micOffLabel={t('micOff')}
                onVolumeChange={isSelf ? undefined : (vol) => onSetPeerVolume(member.socketId, vol)}
              />
            );
          })
        )}
      </div>
    </div>
  );
}
