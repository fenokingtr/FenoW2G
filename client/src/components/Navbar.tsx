import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Globe, Moon, Play, Sparkles, Sun, Contrast } from 'lucide-react';
import { useI18n } from '../i18n/I18nContext';
import { useTheme, type ThemeName } from '../context/ThemeContext';
import { detectClientBrowserInfo, type LocalProfile } from '../lib/identity';
import { BrowserBadge } from './BrowserBadge';
import { ProfileModal } from './ProfileModal';

interface NavbarProps {
  profile: LocalProfile;
  onUpdateProfile: (next: LocalProfile) => void;
  compact?: boolean;
}

export function Navbar({ profile, onUpdateProfile, compact = false }: NavbarProps) {
  const { locale, setLocale, t } = useI18n();
  const { theme, setTheme, ambientGlow, setAmbientGlow } = useTheme();
  const location = useLocation();
  const [profileOpen, setProfileOpen] = useState(false);
  const browserInfo = detectClientBrowserInfo();

  const cycleTheme = () => {
    const order: ThemeName[] = ['obsidian', 'oled', 'daylight'];
    const next = order[(order.indexOf(theme) + 1) % order.length];
    setTheme(next);
  };

  const themeLabel =
    theme === 'obsidian' ? t('themeObsidian') : theme === 'oled' ? t('themeOled') : t('themeDaylight');

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-[var(--border-hairline)] bg-[var(--bg-base)]/90 backdrop-blur-md">
        <div className={`${compact ? 'px-4' : 'max-w-7xl mx-auto px-4 sm:px-6'} h-14 flex items-center justify-between gap-3`}>
          <div className="flex items-center gap-6 min-w-0">
            <Link to="/" className="flex items-center gap-2.5 group shrink-0">
              <span className="w-8 h-8 rounded-lg bg-[var(--accent)] flex items-center justify-center text-white shadow-sm">
                <Play className="w-4 h-4 fill-current ml-0.5" />
              </span>
              <span className="font-extrabold text-base tracking-tight text-[var(--ink-primary)]">
                Feno<span className="text-[var(--accent)]">W2G</span>
              </span>
            </Link>

            <nav className="hidden md:flex items-center gap-1" aria-label="Primary">
              <Link
                to="/"
                className={`px-3 py-1.5 rounded-lg text-sm font-medium transition ${
                  location.pathname === '/'
                    ? 'text-[var(--ink-primary)] bg-[var(--bg-subtle)]'
                    : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                }`}
              >
                {t('navHome')}
              </Link>
              <Link
                to="/about"
                className={`px-3 py-1.5 rounded-lg text-sm font-medium transition ${
                  location.pathname === '/about'
                    ? 'text-[var(--ink-primary)] bg-[var(--bg-subtle)]'
                    : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                }`}
              >
                {t('navAbout')}
              </Link>
            </nav>
          </div>

          <div className="flex items-center gap-2">
            <div className="hidden lg:block">
              <BrowserBadge info={browserInfo} compact />
            </div>

            <button
              type="button"
              onClick={() => setAmbientGlow(!ambientGlow)}
              title={t('ambientGlow')}
              className={`p-2 rounded-lg border text-xs transition ${
                ambientGlow
                  ? 'border-[var(--accent)]/40 bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'border-[var(--border-hairline)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
              }`}
              aria-label={t('ambientGlow')}
            >
              <Sparkles className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={cycleTheme}
              title={themeLabel}
              className="btn-ghost px-2.5 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5"
            >
              {theme === 'obsidian' && <Moon className="w-3.5 h-3.5" />}
              {theme === 'oled' && <Contrast className="w-3.5 h-3.5" />}
              {theme === 'daylight' && <Sun className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">{themeLabel}</span>
            </button>

            <button
              type="button"
              onClick={() => setLocale(locale === 'tr' ? 'en' : 'tr')}
              className="btn-ghost px-2.5 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1"
              aria-label="Toggle Language"
            >
              <Globe className="w-3.5 h-3.5" />
              <span className="uppercase">{locale}</span>
            </button>

            <button
              type="button"
              onClick={() => setProfileOpen(true)}
              className="flex items-center gap-2 pl-1.5 pr-2.5 py-1 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-hairline)] hover:border-[var(--border-strong)] transition"
            >
              <span
                className="w-6 h-6 rounded-md flex items-center justify-center text-sm"
                style={{ backgroundColor: `${profile.color}26` }}
              >
                {profile.avatar}
              </span>
              <span className="text-xs font-semibold max-w-[90px] truncate hidden sm:inline">{profile.username}</span>
            </button>
          </div>
        </div>
      </header>

      {profileOpen && (
        <ProfileModal profile={profile} onSave={onUpdateProfile} onClose={() => setProfileOpen(false)} />
      )}
    </>
  );
}
