import { useState } from 'react';
import { KeyRound, Lock, Settings, X } from 'lucide-react';
import type { ControlMode, RoomSettings } from '@shared/types';
import type { UpdateSettingsPayload } from '@shared/events';
import { useI18n } from '../../i18n/I18nContext';

interface RoomSettingsModalProps {
  settings: RoomSettings;
  isHost: boolean;
  onSave: (patch: UpdateSettingsPayload) => void;
  onClose: () => void;
}

export function RoomSettingsModal({ settings, isHost, onSave, onClose }: RoomSettingsModalProps) {
  const { t } = useI18n();
  const [name, setName] = useState(settings.name);
  const [controlMode, setControlMode] = useState<ControlMode>(settings.controlMode);
  const [locked, setLocked] = useState(settings.locked);
  const [newPassword, setNewPassword] = useState('');
  const [clearPassword, setClearPassword] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const patch: UpdateSettingsPayload = {
      name: name.trim() || settings.name,
      controlMode,
      locked
    };
    if (isHost) {
      if (clearPassword) patch.password = null;
      else if (newPassword.trim()) patch.password = newPassword.trim();
    }
    onSave(patch);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
      <div className="surface-elevated w-full max-w-md rounded-2xl p-6">
        <div className="flex items-center justify-between mb-5">
          <h2 className="text-lg font-bold flex items-center gap-2">
            <Settings className="w-4 h-4 text-[var(--accent)]" />
            <span>{t('roomSettings')}</span>
          </h2>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg text-[var(--ink-muted)] hover:text-[var(--ink-primary)]">
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-[var(--ink-secondary)] mb-1.5">{t('roomNameLabel')}</label>
            <input
              type="text"
              maxLength={60}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="input-field w-full rounded-xl px-3.5 py-2.5 text-sm"
            />
          </div>

          <div>
            <span className="block text-xs font-medium text-[var(--ink-secondary)] mb-1.5">{t('controlModeLabel')}</span>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setControlMode('everyone')}
                className={`px-3 py-2 rounded-xl text-xs font-medium border text-left ${
                  controlMode === 'everyone'
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--ink-primary)]'
                    : 'border-[var(--border-hairline)] bg-[var(--bg-base)] text-[var(--ink-secondary)]'
                }`}
              >
                {t('controlEveryone')}
              </button>
              <button
                type="button"
                onClick={() => setControlMode('host-only')}
                className={`px-3 py-2 rounded-xl text-xs font-medium border text-left ${
                  controlMode === 'host-only'
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--ink-primary)]'
                    : 'border-[var(--border-hairline)] bg-[var(--bg-base)] text-[var(--ink-secondary)]'
                }`}
              >
                {t('controlHostOnly')}
              </button>
            </div>
          </div>

          <label className="flex items-center justify-between p-3 rounded-xl bg-[var(--bg-base)] border border-[var(--border-hairline)] cursor-pointer">
            <span className="text-xs font-medium flex items-center gap-2">
              <Lock className="w-3.5 h-3.5 text-[var(--accent)]" />
              {t('roomLockedLabel')}
            </span>
            <input
              type="checkbox"
              checked={locked}
              onChange={(e) => setLocked(e.target.checked)}
              className="accent-[var(--accent)] w-4 h-4"
            />
          </label>

          {isHost && (
            <div className="space-y-2 pt-2 border-t border-[var(--border-hairline)]">
              <label className="block text-xs font-medium text-[var(--ink-secondary)] flex items-center gap-1.5">
                <KeyRound className="w-3.5 h-3.5 text-[var(--warning)]" />
                <span>{t('newPasswordLabel')}</span>
              </label>
              <input
                type="password"
                maxLength={64}
                disabled={clearPassword}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder={settings.hasPassword ? '••••••••' : t('passwordPlaceholder')}
                className="input-field w-full rounded-xl px-3.5 py-2 text-sm"
              />
              {settings.hasPassword && (
                <label className="inline-flex items-center gap-2 text-xs text-[var(--danger)] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={clearPassword}
                    onChange={(e) => setClearPassword(e.target.checked)}
                    className="accent-[var(--danger)]"
                  />
                  <span>{t('clearPasswordBtn')}</span>
                </label>
              )}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={onClose} className="btn-ghost px-4 py-2 rounded-xl text-sm font-medium">
              {t('cancel')}
            </button>
            <button type="submit" className="btn-primary px-5 py-2 rounded-xl text-sm font-semibold">
              {t('saveSettings')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
