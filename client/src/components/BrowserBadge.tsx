import type { BrowserInfo } from '@shared/types';
import { Monitor, Smartphone } from 'lucide-react';

interface BrowserBadgeProps {
  info: BrowserInfo;
  compact?: boolean;
}

function BrowserGlyph({ name }: { name: string }) {
  const lower = name.toLowerCase();
  if (lower.includes('chrome') || lower.includes('chromium')) {
    return (
      <svg className="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="12" r="10" fill="#2563eb" opacity="0.2" />
        <circle cx="12" cy="12" r="4.2" fill="#38bdf8" />
        <path d="M12 2a10 10 0 0 1 8.66 5H12a5 5 0 0 0-4.33 2.5L4.7 4.4A9.97 9.97 0 0 1 12 2Z" fill="#ef4444" />
        <path d="M2.6 8.5A10 10 0 0 0 11 22l3.8-6.6A5 5 0 0 1 7.2 13L2.6 8.5Z" fill="#22c55e" />
        <path d="M20.66 7A10 10 0 0 1 11 22l3.8-6.6A5 5 0 0 0 17 12a4.9 4.9 0 0 0-.6-2.4L20.66 7Z" fill="#eab308" />
      </svg>
    );
  }
  if (lower.includes('firefox')) {
    return (
      <svg className="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="12" r="9.5" fill="#f97316" />
        <circle cx="13" cy="12" r="4.5" fill="#facc15" />
      </svg>
    );
  }
  if (lower.includes('safari')) {
    return (
      <svg className="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="12" r="9.5" fill="#0ea5e9" />
        <polygon points="15.5,8.5 13,13 8.5,15.5 11,11" fill="#ffffff" />
      </svg>
    );
  }
  if (lower.includes('edge')) {
    return (
      <svg className="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="12" r="9.5" fill="#0284c7" />
        <path d="M7 14c1.5 2.5 5 3.5 8.5 2 0 0-2 3.5-6 3.5S5 16.5 5 14s2-4 5-4c3 0 5 1.5 6 3" fill="#34d399" />
      </svg>
    );
  }
  if (lower.includes('opera')) {
    return (
      <svg className="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="12" r="9.5" fill="#ef4444" />
        <ellipse cx="12" cy="12" rx="3.8" ry="6.2" fill="#090a0d" />
      </svg>
    );
  }
  return (
    <svg className="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeWidth="2" />
      <circle cx="12" cy="12" r="3" fill="currentColor" />
    </svg>
  );
}

export function BrowserBadge({ info, compact = false }: BrowserBadgeProps) {
  const shortVersion = info.version ? info.version.split('.')[0] : '';
  return (
    <span
      className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-xs text-[var(--ink-secondary)] bg-[var(--bg-subtle)] border border-[var(--border-hairline)]"
      title={`${info.browser} ${info.version} · ${info.os} (${info.platform})`}
    >
      <BrowserGlyph name={info.browser} />
      <span className="truncate max-w-[110px]">
        {info.browser}
        {!compact && shortVersion ? ` ${shortVersion}` : ''}
      </span>
      {!compact && (
        <span className="text-[var(--ink-muted)] inline-flex items-center gap-1 border-l border-[var(--border-hairline)] pl-1.5">
          {info.isMobile ? <Smartphone className="w-3 h-3" /> : <Monitor className="w-3 h-3" />}
          <span>{info.os}</span>
        </span>
      )}
    </span>
  );
}
