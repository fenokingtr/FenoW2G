import type { BrowserInfo, UserProfilePayload } from '@shared/types';

export const AVATAR_PRESETS = ['🎬', '🍿', '🎧', '🦊', '🔥', '🚀', '🎮', '⚡', '🐺', '🎭', '🌙', '💎'];
export const COLOR_PRESETS = ['#dc2626', '#e11d48', '#ea580c', '#d97706', '#16a34a', '#0891b2', '#2563eb', '#db2777'];

const STORAGE_KEY = 'fenow2g_profile_v2';
const RECENT_ROOMS_KEY = 'fenow2g_recent_rooms_v2';

export interface LocalProfile {
  clientToken: string;
  username: string;
  avatar: string;
  color: string;
}

export interface RecentRoomEntry {
  roomId: string;
  name: string;
  lastVisited: number;
}

function generateClientToken(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `tok_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
}

export function detectClientBrowserInfo(): BrowserInfo {
  const ua = navigator.userAgent || '';
  let browser = 'Unknown';
  let version = '';

  const matchers: Array<[string, RegExp]> = [
    ['Edge', /Edg\/([\d.]+)/i],
    ['Opera', /OPR\/([\d.]+)/i],
    ['Brave', /Brave\/([\d.]+)/i],
    ['Chrome', /(?:Chrome|CriOS)\/([\d.]+)/i],
    ['Firefox', /(?:Firefox|FxiOS)\/([\d.]+)/i],
    ['Safari', /Version\/([\d.]+).*Safari/i]
  ];

  for (const [name, rx] of matchers) {
    const m = ua.match(rx);
    if (m) {
      browser = name;
      version = m[1] || '';
      break;
    }
  }

  let os = 'Unknown';
  if (/Windows/i.test(ua)) os = 'Windows';
  else if (/Android/i.test(ua)) os = 'Android';
  else if (/iPhone|iPad|iPod/i.test(ua)) os = 'iOS';
  else if (/Mac OS X|Macintosh/i.test(ua)) os = 'macOS';
  else if (/Linux/i.test(ua)) os = 'Linux';

  const isMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(ua);
  return {
    browser,
    version: version.split('.').slice(0, 2).join('.'),
    os,
    platform: navigator.platform || os,
    isMobile
  };
}

export function loadProfile(): LocalProfile {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<LocalProfile>;
      if (parsed.clientToken && parsed.username) {
        return {
          clientToken: parsed.clientToken,
          username: parsed.username,
          avatar: parsed.avatar || '🎬',
          color: parsed.color || '#dc2626'
        };
      }
    }
  } catch {
    // ignore corrupted storage
  }

  const legacyName = localStorage.getItem('fenow2g_username');
  const created: LocalProfile = {
    clientToken: generateClientToken(),
    username: legacyName?.trim() || `İzleyici-${Math.floor(100 + Math.random() * 900)}`,
    avatar: AVATAR_PRESETS[Math.floor(Math.random() * AVATAR_PRESETS.length)],
    color: COLOR_PRESETS[0]
  };
  saveProfile(created);
  return created;
}

export function saveProfile(profile: LocalProfile): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(profile));
  localStorage.setItem('fenow2g_username', profile.username);
}

export function toProfilePayload(profile: LocalProfile): UserProfilePayload {
  return {
    ...profile,
    browserInfo: detectClientBrowserInfo()
  };
}

export function loadRecentRooms(): RecentRoomEntry[] {
  try {
    const raw = localStorage.getItem(RECENT_ROOMS_KEY);
    if (!raw) return [];
    const list = JSON.parse(raw);
    return Array.isArray(list) ? list.slice(0, 6) : [];
  } catch {
    return [];
  }
}

export function recordRecentRoom(roomId: string, name: string): void {
  const existing = loadRecentRooms().filter((r) => r.roomId !== roomId);
  const updated: RecentRoomEntry[] = [{ roomId, name, lastVisited: Date.now() }, ...existing].slice(0, 6);
  localStorage.setItem(RECENT_ROOMS_KEY, JSON.stringify(updated));
}

export function formatTimecode(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

export function parseTimecodeToSeconds(token: string): number | null {
  const parts = token.split(':').map(Number);
  if (parts.some((n) => Number.isNaN(n) || n < 0)) return null;
  if (parts.length === 2 && parts[1] < 60) {
    return parts[0] * 60 + parts[1];
  }
  if (parts.length === 3 && parts[1] < 60 && parts[2] < 60) {
    return parts[0] * 3600 + parts[1] * 60 + parts[2];
  }
  return null;
}
