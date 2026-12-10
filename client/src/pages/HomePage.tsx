import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import {
  ArrowRight,
  Clock,
  Lock,
  MessageSquare,
  Play,
  Radio,
  ShieldCheck,
  Tv2
} from 'lucide-react';
import type { ControlMode } from '@shared/types';
import { useI18n } from '../i18n/I18nContext';
import { useToast } from '../context/ToastContext';
import {
  detectClientBrowserInfo,
  loadRecentRooms,
  saveProfile,
  type LocalProfile
} from '../lib/identity';
import { BrowserBadge } from '../components/BrowserBadge';

interface HomePageProps {
  profile: LocalProfile;
  onUpdateProfile: (next: LocalProfile) => void;
}

export function HomePage({ profile, onUpdateProfile }: HomePageProps) {
  const { t } = useI18n();
  const { pushToast } = useToast();
  const navigate = useNavigate();

  const [username, setUsername] = useState(profile.username);
  const [roomName, setRoomName] = useState('');
  const [password, setPassword] = useState('');
  const [controlMode, setControlMode] = useState<ControlMode>('everyone');
  const [creating, setCreating] = useState(false);
  const [joinInput, setJoinInput] = useState('');

  const browserInfo = detectClientBrowserInfo();
  const recentRooms = loadRecentRooms();

  const handleCreateRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanUser = username.trim();
    if (!cleanUser) return;

    const updatedProfile: LocalProfile = { ...profile, username: cleanUser.slice(0, 24) };
    saveProfile(updatedProfile);
    onUpdateProfile(updatedProfile);

    setCreating(true);
    try {
      const res = await fetch('/api/rooms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: roomName.trim() || undefined,
          password: password.trim() || undefined,
          controlMode,
          hostToken: updatedProfile.clientToken
        })
      });
      if (!res.ok) throw new Error('Room creation failed');
      const data = (await res.json()) as { roomId: string };
      navigate(`/room/${data.roomId}`);
    } catch {
      pushToast('Oda oluşturulamadı. Sunucu bağlantısını kontrol edin.', 'error');
    } finally {
      setCreating(false);
    }
  };

  const handleJoinRoom = (e: React.FormEvent) => {
    e.preventDefault();
    const raw = joinInput.trim();
    if (!raw) return;
    const match = raw.match(/\/room\/([a-zA-Z0-9_-]{4,32})/);
    const code = match ? match[1] : raw.replace(/[^a-zA-Z0-9_-]/g, '');
    if (code.length < 4) {
      pushToast('Geçerli bir oda kodu veya bağlantısı girin.', 'error');
      return;
    }
    navigate(`/room/${code}`);
  };

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 py-10 sm:py-16">
      <section className="grid lg:grid-cols-12 gap-10 lg:gap-12 items-start">
        {/* Left: Editorial Cinema Hero */}
        <div className="lg:col-span-7 space-y-7 pt-2">
          <h1 className="text-4xl sm:text-5xl lg:text-[54px] font-extrabold tracking-[-0.03em] leading-[1.07] text-[var(--ink-primary)]">
            {t('heroTitle')}
          </h1>

          <p className="text-base sm:text-lg text-[var(--ink-secondary)] leading-relaxed max-w-2xl">
            {t('heroSubtitle')}
          </p>

          {/* Join Existing Room Inline Bar */}
          <form onSubmit={handleJoinRoom} className="max-w-xl">
            <label htmlFor="join-room-input" className="block text-xs font-semibold uppercase tracking-wider text-[var(--ink-muted)] mb-2">
              {t('joinExistingHeading')}
            </label>
            <div className="flex gap-2">
              <input
                id="join-room-input"
                type="text"
                value={joinInput}
                onChange={(e) => setJoinInput(e.target.value)}
                placeholder={t('joinRoomPlaceholder')}
                className="input-field flex-1 rounded-xl px-4 py-2.5 text-sm font-mono-code"
              />
              <button type="submit" className="btn-ghost px-5 py-2.5 rounded-xl text-sm font-semibold inline-flex items-center gap-1.5">
                <span>{t('joinRoomBtn')}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </form>

          {/* Recent Rooms */}
          {recentRooms.length > 0 && (
            <div className="pt-1">
              <div className="text-xs font-semibold uppercase tracking-wider text-[var(--ink-muted)] mb-2.5 flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5" />
                <span>{t('recentRoomsTitle')}</span>
              </div>
              <div className="flex flex-wrap gap-2">
                {recentRooms.map((room) => (
                  <Link
                    key={room.roomId}
                    to={`/room/${room.roomId}`}
                    className="surface hover:border-[var(--border-strong)] px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-2 transition"
                  >
                    <span className="text-[var(--ink-primary)] truncate max-w-[140px]">{room.name}</span>
                    <span className="font-mono-code text-[var(--ink-muted)]">#{room.roomId}</span>
                  </Link>
                ))}
              </div>
            </div>
          )}

          {/* Browser Diagnostics Strip */}
          <div className="pt-3 border-t border-[var(--border-hairline)] flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs text-[var(--ink-muted)]">
              <ShieldCheck className="w-4 h-4 text-[var(--success)]" />
              <span>{t('browserDetectedTitle')}:</span>
              <BrowserBadge info={browserInfo} />
            </div>
            <Link to="/about" className="text-xs font-medium text-[var(--ink-secondary)] hover:text-[var(--accent)] transition">
              WebRTC & HLS &rarr;
            </Link>
          </div>
        </div>

        {/* Right: Instant Room Creation Surface */}
        <div className="lg:col-span-5">
          <div className="surface-elevated rounded-2xl p-6 sm:p-7">
            <div className="flex items-center justify-between mb-6">
              <h2 className="text-xl font-bold tracking-tight">{t('createRoomHeading')}</h2>
              <span className="text-xs font-mono-code text-[var(--ink-muted)]">SQLite · Sync v2</span>
            </div>

            <form onSubmit={handleCreateRoom} className="space-y-4">
              <div>
                <label htmlFor="home-username" className="block text-xs font-medium text-[var(--ink-secondary)] mb-1.5">
                  {t('usernameLabel')}
                </label>
                <input
                  id="home-username"
                  type="text"
                  maxLength={24}
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder={t('usernamePlaceholder')}
                  className="input-field w-full rounded-xl px-3.5 py-2.5 text-sm"
                />
              </div>

              <div>
                <label htmlFor="home-room-name" className="block text-xs font-medium text-[var(--ink-secondary)] mb-1.5">
                  {t('roomNameLabel')}
                </label>
                <input
                  id="home-room-name"
                  type="text"
                  maxLength={60}
                  value={roomName}
                  onChange={(e) => setRoomName(e.target.value)}
                  placeholder={t('roomNamePlaceholder')}
                  className="input-field w-full rounded-xl px-3.5 py-2.5 text-sm"
                />
              </div>

              <div>
                <label htmlFor="home-room-password" className="block text-xs font-medium text-[var(--ink-secondary)] mb-1.5 flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5 text-[var(--ink-muted)]" />
                  <span>{t('passwordLabel')}</span>
                </label>
                <input
                  id="home-room-password"
                  type="password"
                  maxLength={64}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={t('passwordPlaceholder')}
                  className="input-field w-full rounded-xl px-3.5 py-2.5 text-sm"
                />
              </div>

              <div>
                <span className="block text-xs font-medium text-[var(--ink-secondary)] mb-1.5">
                  {t('controlModeLabel')}
                </span>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setControlMode('everyone')}
                    className={`px-3 py-2 rounded-xl text-xs font-medium border transition text-left ${
                      controlMode === 'everyone'
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--ink-primary)]'
                        : 'border-[var(--border-hairline)] bg-[var(--bg-base)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    {t('controlEveryone')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setControlMode('host-only')}
                    className={`px-3 py-2 rounded-xl text-xs font-medium border transition text-left ${
                      controlMode === 'host-only'
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--ink-primary)]'
                        : 'border-[var(--border-hairline)] bg-[var(--bg-base)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    {t('controlHostOnly')}
                  </button>
                </div>
              </div>

              <button
                id="create-room-submit"
                type="submit"
                disabled={creating || !username.trim()}
                className="btn-primary w-full py-3 rounded-xl text-sm font-bold inline-flex items-center justify-center gap-2 mt-2"
              >
                <Play className="w-4 h-4 fill-current" />
                <span>{creating ? t('creatingRoom') : t('createRoomBtn')}</span>
              </button>
            </form>
          </div>
        </div>
      </section>

      {/* Architectural Capabilities Strip */}
      <section className="mt-16 pt-12 border-t border-[var(--border-hairline)] grid md:grid-cols-3 gap-8">
        <div className="space-y-2.5">
          <div className="w-9 h-9 rounded-lg bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center">
            <Radio className="w-5 h-5" />
          </div>
          <h3 className="text-base font-bold tracking-tight">{t('featureSyncTitle')}</h3>
          <p className="text-sm text-[var(--ink-secondary)] leading-relaxed">{t('featureSyncDesc')}</p>
        </div>

        <div className="space-y-2.5">
          <div className="w-9 h-9 rounded-lg bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center">
            <Tv2 className="w-5 h-5" />
          </div>
          <h3 className="text-base font-bold tracking-tight">{t('featureMediaTitle')}</h3>
          <p className="text-sm text-[var(--ink-secondary)] leading-relaxed">{t('featureMediaDesc')}</p>
        </div>

        <div className="space-y-2.5">
          <div className="w-9 h-9 rounded-lg bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center">
            <MessageSquare className="w-5 h-5" />
          </div>
          <h3 className="text-base font-bold tracking-tight">{t('featureSocialTitle')}</h3>
          <p className="text-sm text-[var(--ink-secondary)] leading-relaxed">{t('featureSocialDesc')}</p>
        </div>
      </section>
    </main>
  );
}
