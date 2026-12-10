import {
  Check,
  Copy,
  KeyRound,
  Lock,
  Maximize2,
  Minimize2,
  PanelRightClose,
  PanelRightOpen,
  Settings,
  Shield,
  Users
} from 'lucide-react';
import { useState } from 'react';
import type { RoomSettings } from '@shared/types';
import { useI18n } from '../../i18n/I18nContext';
import { useToast } from '../../context/ToastContext';

interface RoomHeaderProps {
  roomId: string;
  settings: RoomSettings;
  memberCount: number;
  canModerate: boolean;
  cinemaMode: boolean;
  sidebarOpen: boolean;
  onToggleCinema: () => void;
  onToggleSidebar: () => void;
  onOpenSettings: () => void;
}

export function RoomHeader({
  roomId,
  settings,
  memberCount,
  canModerate,
  cinemaMode,
  sidebarOpen,
  onToggleCinema,
  onToggleSidebar,
  onOpenSettings
}: RoomHeaderProps) {
  const { t } = useI18n();
  const { pushToast } = useToast();
  const [copied, setCopied] = useState(false);

  const handleCopyLink = async () => {
    const shareUrl = `${window.location.origin}/room/${roomId}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      pushToast(t('linkCopied'), 'success');
      setTimeout(() => setCopied(false), 2000);
    } catch {
      pushToast(shareUrl, 'info');
    }
  };

  return (
    <div className="surface rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
      <div className="flex flex-wrap items-center gap-2.5 min-w-0">
        <h1 className="text-base sm:text-lg font-bold tracking-tight truncate max-w-[240px] sm:max-w-xs">
          {settings.name}
        </h1>
        <span className="font-mono-code text-xs px-2 py-0.5 rounded bg-[var(--bg-subtle)] text-[var(--ink-secondary)]">
          #{roomId}
        </span>

        <span className="inline-flex items-center gap-1 text-xs text-[var(--ink-secondary)] px-2 py-0.5 rounded bg-[var(--bg-base)] border border-[var(--border-hairline)]">
          <Users className="w-3.5 h-3.5 text-[var(--accent)]" />
          <strong>{memberCount}</strong>
        </span>

        {settings.hasPassword && (
          <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded bg-[var(--bg-subtle)] text-[var(--ink-secondary)]">
            <KeyRound className="w-3 h-3 text-[var(--warning)]" />
            {t('passwordBadge')}
          </span>
        )}

        {settings.locked && (
          <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded bg-[var(--accent-soft)] text-[var(--accent)]">
            <Lock className="w-3 h-3" />
            {t('lockedBadge')}
          </span>
        )}

        {settings.controlMode === 'host-only' && (
          <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded bg-[var(--bg-subtle)] text-[var(--ink-secondary)]">
            <Shield className="w-3 h-3 text-[var(--accent)]" />
            {t('hostOnlyBadge')}
          </span>
        )}
      </div>

      <div className="flex items-center gap-1.5">
        <button
          id="copy-invite-btn"
          type="button"
          onClick={handleCopyLink}
          className="btn-primary px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5"
        >
          {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
          <span>{t('copyLink')}</span>
        </button>

        <button
          type="button"
          onClick={onToggleCinema}
          className="btn-ghost px-2.5 py-1.5 rounded-lg text-xs font-medium hidden lg:inline-flex items-center gap-1.5"
          title={cinemaMode ? t('exitCinema') : t('cinemaMode')}
        >
          {cinemaMode ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          <span className="hidden xl:inline">{cinemaMode ? t('exitCinema') : t('cinemaMode')}</span>
        </button>

        <button
          type="button"
          onClick={onToggleSidebar}
          className="btn-ghost p-1.5 rounded-lg hidden lg:inline-flex items-center justify-center"
          title={t('toggleSidebar')}
          aria-label={t('toggleSidebar')}
        >
          {sidebarOpen ? <PanelRightClose className="w-4 h-4" /> : <PanelRightOpen className="w-4 h-4" />}
        </button>

        {canModerate && (
          <button
            id="room-settings-btn"
            type="button"
            onClick={onOpenSettings}
            className="btn-ghost p-1.5 rounded-lg inline-flex items-center justify-center"
            title={t('roomSettings')}
            aria-label={t('roomSettings')}
          >
            <Settings className="w-4 h-4" />
          </button>
        )}
      </div>
    </div>
  );
}
