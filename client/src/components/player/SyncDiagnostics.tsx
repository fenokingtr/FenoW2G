import { Activity, RefreshCw, Wifi, WifiOff } from 'lucide-react';
import { useI18n } from '../../i18n/I18nContext';

interface SyncDiagnosticsProps {
  connected: boolean;
  rttMs: number;
  driftMs: number;
  clockOffsetMs: number;
  onResync: () => void;
}

export function SyncDiagnostics({ connected, rttMs, driftMs, clockOffsetMs, onResync }: SyncDiagnosticsProps) {
  const { t } = useI18n();
  const isHealthy = connected && driftMs < 1200;

  return (
    <div className="flex flex-wrap items-center gap-2 text-xs">
      <div
        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[var(--bg-base)] border border-[var(--border-hairline)]"
        title={`${t('clockOffset')}: ${clockOffsetMs}ms`}
      >
        {connected ? (
          <Wifi className={`w-3.5 h-3.5 ${isHealthy ? 'text-[var(--success)]' : 'text-[var(--warning)]'}`} />
        ) : (
          <WifiOff className="w-3.5 h-3.5 text-[var(--danger)]" />
        )}
        <span className="font-semibold">
          {!connected ? t('syncOffline') : isHealthy ? t('syncHealthy') : t('syncDrifting')}
        </span>
      </div>

      <div className="hidden sm:inline-flex items-center gap-3 px-2.5 py-1 rounded-lg bg-[var(--bg-base)] border border-[var(--border-hairline)] font-mono-code text-[11px] text-[var(--ink-secondary)]">
        <span className="inline-flex items-center gap-1">
          <Activity className="w-3 h-3 text-[var(--ink-muted)]" />
          {t('latency')}: <strong className="text-[var(--ink-primary)]">{rttMs}ms</strong>
        </span>
        <span className="border-l border-[var(--border-hairline)] pl-3">
          {t('drift')}: <strong className="text-[var(--ink-primary)]">{Math.round(driftMs)}ms</strong>
        </span>
      </div>

      <button
        type="button"
        onClick={onResync}
        className="btn-ghost px-2.5 py-1 rounded-lg text-xs inline-flex items-center gap-1.5"
        title={t('resyncNow')}
      >
        <RefreshCw className="w-3 h-3" />
        <span className="hidden md:inline">{t('resyncNow')}</span>
      </button>
    </div>
  );
}
