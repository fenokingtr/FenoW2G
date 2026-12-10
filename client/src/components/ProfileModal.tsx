import { useState } from 'react';
import { X } from 'lucide-react';
import { AVATAR_PRESETS, COLOR_PRESETS, type LocalProfile } from '../lib/identity';
import { useI18n } from '../i18n/I18nContext';

interface ProfileModalProps {
  profile: LocalProfile;
  onSave: (next: LocalProfile) => void;
  onClose: () => void;
}

export function ProfileModal({ profile, onSave, onClose }: ProfileModalProps) {
  const { t } = useI18n();
  const [username, setUsername] = useState(profile.username);
  const [avatar, setAvatar] = useState(profile.avatar);
  const [color, setColor] = useState(profile.color);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = username.trim();
    if (!clean) return;
    onSave({ ...profile, username: clean.slice(0, 24), avatar, color });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
      <div className="surface-elevated w-full max-w-md rounded-2xl p-6">
        <div className="flex items-center justify-between mb-5">
          <h2 className="text-lg font-bold tracking-tight">{t('profileTitle')}</h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[var(--ink-muted)] hover:text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)]"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5">
          <div className="flex items-center gap-4 p-3 rounded-xl bg-[var(--bg-base)] border border-[var(--border-hairline)]">
            <div
              className="w-12 h-12 rounded-xl flex items-center justify-center text-2xl shrink-0"
              style={{ backgroundColor: `${color}26`, border: `1px solid ${color}` }}
            >
              {avatar}
            </div>
            <div className="min-w-0">
              <div className="font-semibold truncate" style={{ color }}>
                {username.trim() || '...'}
              </div>
              <div className="text-xs text-[var(--ink-muted)] font-mono-code truncate">
                ID: {profile.clientToken.slice(0, 8)}
              </div>
            </div>
          </div>

          <div>
            <label htmlFor="profile-username" className="block text-xs font-medium text-[var(--ink-secondary)] mb-1.5">
              {t('usernameLabel')}
            </label>
            <input
              id="profile-username"
              type="text"
              maxLength={24}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="input-field w-full rounded-xl px-3.5 py-2.5 text-sm"
              required
            />
          </div>

          <div>
            <span className="block text-xs font-medium text-[var(--ink-secondary)] mb-2">{t('avatarLabel')}</span>
            <div className="grid grid-cols-6 gap-2">
              {AVATAR_PRESETS.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => setAvatar(emoji)}
                  className={`h-10 rounded-xl text-xl flex items-center justify-center transition ${
                    avatar === emoji
                      ? 'bg-[var(--accent-soft)] border border-[var(--accent)]'
                      : 'bg-[var(--bg-base)] border border-[var(--border-hairline)] hover:border-[var(--border-strong)]'
                  }`}
                >
                  {emoji}
                </button>
              ))}
            </div>
          </div>

          <div>
            <span className="block text-xs font-medium text-[var(--ink-secondary)] mb-2">{t('colorLabel')}</span>
            <div className="flex flex-wrap gap-2.5">
              {COLOR_PRESETS.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  onClick={() => setColor(hex)}
                  className={`w-8 h-8 rounded-full transition-transform ${
                    color === hex ? 'scale-110 ring-2 ring-offset-2 ring-offset-[var(--bg-elevated)] ring-[var(--ink-primary)]' : 'hover:scale-105'
                  }`}
                  style={{ backgroundColor: hex }}
                  aria-label={`Select color ${hex}`}
                />
              ))}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={onClose} className="btn-ghost px-4 py-2 rounded-xl text-sm font-medium">
              {t('cancel')}
            </button>
            <button type="submit" className="btn-primary px-5 py-2 rounded-xl text-sm font-semibold">
              {t('saveProfile')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
