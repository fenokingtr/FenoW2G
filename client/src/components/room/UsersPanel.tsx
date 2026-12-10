import {
  Crown,
  Headphones,
  MessageSquareOff,
  Mic,
  MonitorUp,
  Shield,
  UserMinus,
  Video
} from 'lucide-react';
import type { RoomMember, UserRole } from '@shared/types';
import { useI18n } from '../../i18n/I18nContext';
import { BrowserBadge } from '../BrowserBadge';

interface UsersPanelProps {
  members: RoomMember[];
  selfSocketId: string;
  isHost: boolean;
  canModerate: boolean;
  onSetRole: (targetSocketId: string, role: Exclude<UserRole, 'host'>) => void;
  onTransferHost: (targetSocketId: string) => void;
  onToggleMute: (targetSocketId: string) => void;
  onKick: (targetSocketId: string) => void;
}

export function UsersPanel({
  members,
  selfSocketId,
  isHost,
  canModerate,
  onSetRole,
  onTransferHost,
  onToggleMute,
  onKick
}: UsersPanelProps) {
  const { t } = useI18n();

  const sorted = [...members].sort((a, b) => {
    const rank = { host: 0, mod: 1, member: 2 };
    return rank[a.role] - rank[b.role] || a.joinedAt - b.joinedAt;
  });

  return (
    <div className="flex-1 overflow-y-auto p-3 space-y-2 min-h-[260px]">
      {sorted.map((member) => {
        const isSelf = member.socketId === selfSocketId;
        const canActOnTarget =
          canModerate &&
          !isSelf &&
          member.role !== 'host' &&
          (isHost || member.role === 'member');

        return (
          <div
            key={member.socketId}
            className="p-2.5 rounded-xl bg-[var(--bg-base)] border border-[var(--border-hairline)] space-y-2"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div
                  className="w-9 h-9 rounded-xl flex items-center justify-center text-lg shrink-0"
                  style={{ backgroundColor: `${member.color}24`, border: `1px solid ${member.color}` }}
                >
                  {member.avatar}
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="text-sm font-bold truncate" style={{ color: member.color }}>
                      {member.username}
                    </span>
                    {isSelf && <span className="text-[10px] text-[var(--ink-muted)]">({t('youLabel')})</span>}
                    {member.role === 'host' && (
                      <span title={t('roleHost')}>
                        <Crown className="w-3.5 h-3.5 text-amber-400" />
                      </span>
                    )}
                    {member.role === 'mod' && (
                      <span title={t('roleMod')}>
                        <Shield className="w-3.5 h-3.5 text-sky-400" />
                      </span>
                    )}
                    {member.muted && (
                      <span title="Muted">
                        <MessageSquareOff className="w-3.5 h-3.5 text-[var(--danger)]" />
                      </span>
                    )}
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                    <BrowserBadge info={member.browserInfo} compact />
                    {member.voiceState.inCall && (
                      <span className="inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-400">
                        {member.voiceState.micOn ? <Mic className="w-2.5 h-2.5" /> : <Headphones className="w-2.5 h-2.5" />}
                        {member.voiceState.camOn && <Video className="w-2.5 h-2.5" />}
                      </span>
                    )}
                    {member.voiceState.screenSharing && (
                      <span className="inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded bg-[var(--accent-soft)] text-[var(--accent)]">
                        <MonitorUp className="w-2.5 h-2.5" />
                        Live
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {canActOnTarget && (
              <div className="flex flex-wrap gap-1.5 pt-1.5 border-t border-[var(--border-hairline)]">
                {isHost && (
                  <>
                    <button
                      type="button"
                      onClick={() => onSetRole(member.socketId, member.role === 'mod' ? 'member' : 'mod')}
                      className="btn-ghost px-2 py-1 rounded-md text-[11px] inline-flex items-center gap-1"
                    >
                      <Shield className="w-3 h-3" />
                      <span>{member.role === 'mod' ? t('removeMod') : t('makeMod')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onTransferHost(member.socketId)}
                      className="btn-ghost px-2 py-1 rounded-md text-[11px] inline-flex items-center gap-1"
                    >
                      <Crown className="w-3 h-3 text-amber-400" />
                      <span>{t('transferHost')}</span>
                    </button>
                  </>
                )}

                <button
                  type="button"
                  onClick={() => onToggleMute(member.socketId)}
                  className="btn-ghost px-2 py-1 rounded-md text-[11px] inline-flex items-center gap-1"
                >
                  <MessageSquareOff className="w-3 h-3" />
                  <span>{member.muted ? t('unmuteUser') : t('muteUser')}</span>
                </button>

                <button
                  type="button"
                  onClick={() => onKick(member.socketId)}
                  className="px-2 py-1 rounded-md text-[11px] inline-flex items-center gap-1 bg-red-500/10 text-red-400 hover:bg-red-500/20"
                >
                  <UserMinus className="w-3 h-3" />
                  <span>{t('kickUser')}</span>
                </button>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
