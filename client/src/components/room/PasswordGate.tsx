import { useState } from 'react';
import { Link } from 'react-router-dom';
import { KeyRound, Lock, ShieldAlert } from 'lucide-react';
import { useI18n } from '../../i18n/I18nContext';

interface PasswordGateProps {
  mode: 'password' | 'locked' | 'kicked';
  errorCode?: string | null;
  onSubmitPassword?: (password: string) => void;
}

export function PasswordGate({ mode, errorCode, onSubmitPassword }: PasswordGateProps) {
  const { t } = useI18n();
  const [password, setPassword] = useState('');

  if (mode === 'locked' || mode === 'kicked') {
    return (
      <main className="min-h-[70vh] flex items-center justify-center p-4">
        <div className="surface-elevated max-w-md w-full rounded-2xl p-8 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center mx-auto">
            {mode === 'locked' ? <Lock className="w-6 h-6" /> : <ShieldAlert className="w-6 h-6" />}
          </div>
          <h1 className="text-xl font-bold">
            {mode === 'locked' ? t('roomLockedTitle') : t('kickedMessage')}
          </h1>
          <p className="text-sm text-[var(--ink-secondary)]">
            {mode === 'locked' ? t('roomLockedDesc') : errorCode || t('kickedMessage')}
          </p>
          <Link to="/" className="btn-primary inline-block px-5 py-2.5 rounded-xl text-sm font-semibold">
            {t('backHome')}
          </Link>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-[70vh] flex items-center justify-center p-4">
      <div className="surface-elevated max-w-md w-full rounded-2xl p-8 space-y-5">
        <div className="text-center space-y-2">
          <div className="w-12 h-12 rounded-2xl bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center mx-auto">
            <KeyRound className="w-6 h-6" />
          </div>
          <h1 className="text-xl font-bold">{t('passwordGateTitle')}</h1>
          <p className="text-sm text-[var(--ink-secondary)]">{t('passwordGateDesc')}</p>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (password.trim()) onSubmitPassword?.(password.trim());
          }}
          className="space-y-3"
        >
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="••••••••"
            className="input-field w-full rounded-xl px-4 py-3 text-sm text-center tracking-widest"
            autoFocus
            required
          />
          {errorCode === 'INVALID_PASSWORD' && (
            <p className="text-xs text-[var(--danger)] text-center">{t('errInvalidPassword')}</p>
          )}
          <button type="submit" className="btn-primary w-full py-2.5 rounded-xl text-sm font-bold">
            {t('passwordGateSubmit')}
          </button>
        </form>
      </div>
    </main>
  );
}
