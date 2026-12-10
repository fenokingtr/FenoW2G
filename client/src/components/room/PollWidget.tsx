import { useState } from 'react';
import { BarChart3, CheckCircle2, Plus, X } from 'lucide-react';
import type { RoomPoll } from '@shared/types';
import { useI18n } from '../../i18n/I18nContext';

interface PollWidgetProps {
  poll: RoomPoll | null;
  selfToken: string;
  canClose: boolean;
  onVote: (pollId: string, optionId: string) => void;
  onClosePoll: (pollId: string) => void;
}

export function PollWidget({ poll, selfToken, canClose, onVote, onClosePoll }: PollWidgetProps) {
  const { t } = useI18n();
  if (!poll) return null;

  const totalVotes = poll.options.reduce((acc, opt) => acc + opt.voterTokens.length, 0);

  return (
    <div className="p-3 rounded-xl bg-[var(--bg-base)] border border-[var(--border-strong)] space-y-2.5">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--accent)]">
            <BarChart3 className="w-3.5 h-3.5" />
            <span>{poll.closed ? t('pollClosed') : poll.createdBy}</span>
          </div>
          <p className="text-xs font-bold text-[var(--ink-primary)] mt-0.5 leading-snug">{poll.question}</p>
        </div>

        {!poll.closed && canClose && (
          <button
            type="button"
            onClick={() => onClosePoll(poll.id)}
            className="text-[11px] text-[var(--ink-muted)] hover:text-[var(--danger)] shrink-0"
          >
            {t('closePoll')}
          </button>
        )}
      </div>

      <div className="space-y-1.5">
        {poll.options.map((opt) => {
          const votes = opt.voterTokens.length;
          const pct = totalVotes > 0 ? Math.round((votes / totalVotes) * 100) : 0;
          const voted = opt.voterTokens.includes(selfToken);

          return (
            <button
              key={opt.id}
              type="button"
              disabled={poll.closed}
              onClick={() => onVote(poll.id, opt.id)}
              className={`relative w-full text-left rounded-lg overflow-hidden border px-2.5 py-1.5 text-xs transition ${
                voted
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                  : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)]'
              }`}
            >
              <div
                className="absolute inset-y-0 left-0 bg-[var(--accent)]/20 transition-all duration-300"
                style={{ width: `${pct}%` }}
              />
              <div className="relative flex items-center justify-between gap-2">
                <span className="font-medium flex items-center gap-1.5 truncate">
                  {voted && <CheckCircle2 className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />}
                  <span className="truncate">{opt.label}</span>
                </span>
                <span className="font-mono-code text-[11px] text-[var(--ink-secondary)] shrink-0">
                  {votes} ({pct}%)
                </span>
              </div>
            </button>
          );
        })}
      </div>

      <div className="text-[11px] text-[var(--ink-muted)] text-right font-mono-code">
        {totalVotes} {t('votes')}
      </div>
    </div>
  );
}

interface CreatePollModalProps {
  onCreate: (question: string, options: string[]) => void;
  onClose: () => void;
}

export function CreatePollModal({ onCreate, onClose }: CreatePollModalProps) {
  const { t } = useI18n();
  const [question, setQuestion] = useState('');
  const [options, setOptions] = useState(['', '']);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanOptions = options.map((o) => o.trim()).filter(Boolean);
    if (!question.trim() || cleanOptions.length < 2) return;
    onCreate(question.trim(), cleanOptions);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
      <div className="surface-elevated w-full max-w-md rounded-2xl p-6">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-base font-bold flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-[var(--accent)]" />
            <span>{t('createPoll')}</span>
          </h3>
          <button type="button" onClick={onClose} className="p-1 text-[var(--ink-muted)] hover:text-[var(--ink-primary)]">
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-[var(--ink-secondary)] mb-1">{t('pollQuestion')}</label>
            <input
              type="text"
              maxLength={140}
              required
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              className="input-field w-full rounded-xl px-3.5 py-2 text-sm"
              autoFocus
            />
          </div>

          <div className="space-y-2">
            {options.map((opt, idx) => (
              <div key={idx} className="flex gap-2">
                <input
                  type="text"
                  maxLength={60}
                  required={idx < 2}
                  value={opt}
                  onChange={(e) => {
                    const next = [...options];
                    next[idx] = e.target.value;
                    setOptions(next);
                  }}
                  placeholder={`${t('pollOption')} ${idx + 1}`}
                  className="input-field flex-1 rounded-xl px-3 py-2 text-sm"
                />
                {options.length > 2 && (
                  <button
                    type="button"
                    onClick={() => setOptions(options.filter((_, i) => i !== idx))}
                    className="btn-ghost px-2.5 rounded-xl"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
            ))}

            {options.length < 6 && (
              <button
                type="button"
                onClick={() => setOptions([...options, ''])}
                className="text-xs font-medium text-[var(--accent)] inline-flex items-center gap-1 hover:underline"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{t('addOption')}</span>
              </button>
            )}
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={onClose} className="btn-ghost px-4 py-2 rounded-xl text-xs font-medium">
              {t('cancel')}
            </button>
            <button type="submit" className="btn-primary px-4 py-2 rounded-xl text-xs font-semibold">
              {t('startPoll')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
