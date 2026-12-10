import { useState } from 'react';
import {
  GripVertical,
  History,
  ListMusic,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  Trash2,
  X
} from 'lucide-react';
import type { LoopMode, MediaItem } from '@shared/types';
import { useI18n } from '../../i18n/I18nContext';

interface PlaylistPanelProps {
  playlist: MediaItem[];
  history: MediaItem[];
  loopMode: LoopMode;
  shuffle: boolean;
  canControl: boolean;
  canModerate: boolean;
  onPlayItem: (itemId: string) => void;
  onRemoveItem: (itemId: string) => void;
  onReorder: (orderedIds: string[]) => void;
  onClear: () => void;
  onReplayHistory: (item: MediaItem) => void;
  onChangeLoop: (mode: LoopMode) => void;
  onToggleShuffle: () => void;
}

export function PlaylistPanel({
  playlist,
  history,
  loopMode,
  shuffle,
  canControl,
  canModerate,
  onPlayItem,
  onRemoveItem,
  onReorder,
  onClear,
  onReplayHistory,
  onChangeLoop,
  onToggleShuffle
}: PlaylistPanelProps) {
  const { t } = useI18n();
  const [subTab, setSubTab] = useState<'queue' | 'history'>('queue');
  const [draggedId, setDraggedId] = useState<string | null>(null);

  const cycleLoop = () => {
    const order: LoopMode[] = ['none', 'all', 'one'];
    const next = order[(order.indexOf(loopMode) + 1) % order.length];
    onChangeLoop(next);
  };

  const handleDropOn = (targetId: string) => {
    if (!draggedId || draggedId === targetId || !canControl) return;
    const ids = playlist.map((i) => i.id);
    const fromIdx = ids.indexOf(draggedId);
    const toIdx = ids.indexOf(targetId);
    if (fromIdx === -1 || toIdx === -1) return;
    ids.splice(fromIdx, 1);
    ids.splice(toIdx, 0, draggedId);
    onReorder(ids);
    setDraggedId(null);
  };

  return (
    <div className="flex flex-col h-full min-h-0">
      {/* Sub-tabs + Queue Controls */}
      <div className="px-3 py-2 border-b border-[var(--border-hairline)] flex items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setSubTab('queue')}
            className={`px-2.5 py-1 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 ${
              subTab === 'queue'
                ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
            }`}
          >
            <ListMusic className="w-3.5 h-3.5" />
            <span>
              {t('playlistQueue')} ({playlist.length})
            </span>
          </button>

          <button
            type="button"
            onClick={() => setSubTab('history')}
            className={`px-2.5 py-1 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 ${
              subTab === 'history'
                ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            <span>{t('playlistHistory')}</span>
          </button>
        </div>

        {subTab === 'queue' && (
          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={!canModerate}
              onClick={cycleLoop}
              className={`p-1.5 rounded-lg border text-xs transition ${
                loopMode !== 'none'
                  ? 'border-[var(--accent)]/50 bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'border-[var(--border-hairline)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
              }`}
              title={loopMode === 'one' ? t('loopOne') : loopMode === 'all' ? t('loopAll') : t('loopNone')}
            >
              {loopMode === 'one' ? <Repeat1 className="w-3.5 h-3.5" /> : <Repeat className="w-3.5 h-3.5" />}
            </button>

            <button
              type="button"
              disabled={!canModerate}
              onClick={onToggleShuffle}
              className={`p-1.5 rounded-lg border text-xs transition ${
                shuffle
                  ? 'border-[var(--accent)]/50 bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'border-[var(--border-hairline)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
              }`}
              title={t('shuffle')}
            >
              <Shuffle className="w-3.5 h-3.5" />
            </button>

            {canControl && playlist.length > 0 && (
              <button
                type="button"
                onClick={onClear}
                className="btn-ghost p-1.5 rounded-lg hover:text-[var(--danger)]"
                title={t('clearQueue')}
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}
      </div>

      {/* Queue List */}
      <div className="flex-1 overflow-y-auto p-3 space-y-2 min-h-[260px]">
        {subTab === 'queue' ? (
          playlist.length === 0 ? (
            <p className="text-xs text-[var(--ink-muted)] text-center py-10 px-4 leading-relaxed">
              {t('playlistEmpty')}
            </p>
          ) : (
            <>
              {canControl && (
                <div className="text-[11px] text-[var(--ink-muted)] px-1">{t('dragHint')}</div>
              )}
              {playlist.map((item, idx) => (
                <div
                  key={item.id}
                  draggable={canControl}
                  onDragStart={() => setDraggedId(item.id)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => handleDropOn(item.id)}
                  className={`flex items-center gap-2 p-2 rounded-xl bg-[var(--bg-base)] border transition ${
                    draggedId === item.id
                      ? 'border-[var(--accent)] opacity-60'
                      : 'border-[var(--border-hairline)] hover:border-[var(--border-strong)]'
                  }`}
                >
                  {canControl && <GripVertical className="w-3.5 h-3.5 text-[var(--ink-muted)] cursor-grab shrink-0" />}
                  <span className="font-mono-code text-[11px] text-[var(--ink-muted)] w-4 text-center shrink-0">
                    {idx + 1}
                  </span>
                  {item.thumbnail ? (
                    <img
                      src={item.thumbnail}
                      alt=""
                      className="w-14 h-9 rounded-md object-cover bg-black shrink-0"
                      loading="lazy"
                    />
                  ) : (
                    <div className="w-14 h-9 rounded-md bg-[var(--bg-subtle)] flex items-center justify-center text-[10px] font-mono-code uppercase text-[var(--ink-muted)] shrink-0">
                      {item.sourceType}
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold truncate text-[var(--ink-primary)]">{item.title}</div>
                    <div className="text-[11px] text-[var(--ink-muted)] truncate">{item.addedBy}</div>
                  </div>
                  {canControl && (
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => onPlayItem(item.id)}
                        className="p-1.5 rounded-lg bg-[var(--accent-soft)] text-[var(--accent)] hover:bg-[var(--accent)] hover:text-white transition"
                        title={t('playNow')}
                      >
                        <Play className="w-3 h-3 fill-current" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onRemoveItem(item.id)}
                        className="p-1.5 rounded-lg text-[var(--ink-muted)] hover:text-[var(--danger)] transition"
                        title="Remove"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </>
          )
        ) : history.length === 0 ? (
          <p className="text-xs text-[var(--ink-muted)] text-center py-10 px-4">{t('historyEmpty')}</p>
        ) : (
          history.map((item) => (
            <div
              key={`${item.id}_${item.addedAt}`}
              className="flex items-center gap-2.5 p-2 rounded-xl bg-[var(--bg-base)] border border-[var(--border-hairline)]"
            >
              {item.thumbnail ? (
                <img src={item.thumbnail} alt="" className="w-12 h-8 rounded object-cover shrink-0" loading="lazy" />
              ) : (
                <div className="w-12 h-8 rounded bg-[var(--bg-subtle)] flex items-center justify-center text-[10px] font-mono-code uppercase text-[var(--ink-muted)] shrink-0">
                  {item.sourceType}
                </div>
              )}
              <div className="min-w-0 flex-1">
                <div className="text-xs font-medium truncate">{item.title}</div>
                <div className="text-[11px] text-[var(--ink-muted)] truncate">{item.addedBy}</div>
              </div>
              {canControl && (
                <button
                  type="button"
                  onClick={() => onReplayHistory(item)}
                  className="btn-ghost p-1.5 rounded-lg shrink-0"
                  title={t('playNow')}
                >
                  <Play className="w-3 h-3 fill-current" />
                </button>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
}
