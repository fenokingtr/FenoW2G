import { useRef, useState } from 'react';
import {
  Captions,
  FolderOpen,
  Link2,
  ListPlus,
  Loader2,
  MonitorUp,
  Play,
  Search,
  Square,
  X
} from 'lucide-react';
import type { ResolvedMediaResponse, YouTubeSearchResult } from '@shared/types';
import { useI18n } from '../../i18n/I18nContext';
import { useToast } from '../../context/ToastContext';

interface MediaInputBarProps {
  canControl: boolean;
  isScreenSharing: boolean;
  supportsSubtitles: boolean;
  onPlayMedia: (payload: {
    url: string;
    title?: string;
    sourceType?: ResolvedMediaResponse['sourceType'];
    resolvedUrl?: string;
    mediaId?: string;
    thumbnail?: string;
    channel?: string;
    duration?: number;
  }) => void;
  onQueueMedia: (payload: {
    url: string;
    title?: string;
    sourceType?: ResolvedMediaResponse['sourceType'];
    resolvedUrl?: string;
    mediaId?: string;
    thumbnail?: string;
    channel?: string;
    duration?: number;
  }) => void;
  onSelectLocalFile: (file: File) => void;
  onSelectSubtitleFile: (file: File) => void;
  onStartScreenShare: () => void;
  onStopScreenShare: () => void;
}

export function MediaInputBar({
  canControl,
  isScreenSharing,
  supportsSubtitles,
  onPlayMedia,
  onQueueMedia,
  onSelectLocalFile,
  onSelectSubtitleFile,
  onStartScreenShare,
  onStopScreenShare
}: MediaInputBarProps) {
  const { t } = useI18n();
  const { pushToast } = useToast();

  const [urlInput, setUrlInput] = useState('');
  const [resolving, setResolving] = useState(false);

  // YouTube search drawer
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<YouTubeSearchResult[]>([]);

  const localFileInputRef = useRef<HTMLInputElement>(null);
  const subtitleInputRef = useRef<HTMLInputElement>(null);

  const resolveAndDispatch = async (mode: 'play' | 'queue') => {
    const raw = urlInput.trim();
    if (!raw) return;

    if (mode === 'play' && !canControl) {
      pushToast(t('errNoPermission'), 'error');
      return;
    }

    setResolving(true);
    try {
      const res = await fetch('/api/media/resolve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: raw })
      });
      const data = await res.json();
      if (!res.ok) {
        const code = data?.error;
        if (code === 'SITE_BLOCKED_USE_SCREENSHARE') pushToast(t('errSiteBlocked'), 'error');
        else if (code === 'PRIVATE_HOST_BLOCKED') pushToast(t('errPrivateHost'), 'error');
        else pushToast(t('errNoMedia'), 'error');
        return;
      }

      const resolved = data as ResolvedMediaResponse;
      if (mode === 'play') onPlayMedia(resolved);
      else onQueueMedia(resolved);

      setUrlInput('');
      if (resolved.note === 'EMBED_SYNC_LIMITED') {
        pushToast(t('embedLimitedSync'), 'info');
      }
    } catch {
      pushToast(t('errNoMedia'), 'error');
    } finally {
      setResolving(false);
    }
  };

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchQuery.trim();
    if (q.length < 2) return;
    setSearching(true);
    try {
      const res = await fetch(`/api/media/search?q=${encodeURIComponent(q)}`);
      const data = (await res.json()) as { results: YouTubeSearchResult[] };
      setSearchResults(data.results || []);
    } catch {
      setSearchResults([]);
    } finally {
      setSearching(false);
    }
  };

  return (
    <div className="space-y-2.5">
      <div className="surface rounded-xl p-2 flex flex-col sm:flex-row gap-2">
        <div className="relative flex-1 flex items-center">
          <Link2 className="w-4 h-4 text-[var(--ink-muted)] absolute left-3 pointer-events-none" />
          <input
            id="media-url-input"
            type="text"
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                void resolveAndDispatch(canControl ? 'play' : 'queue');
              }
            }}
            placeholder={t('mediaPlaceholder')}
            className="input-field w-full rounded-lg pl-9 pr-3 py-2 text-sm"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            id="media-play-btn"
            type="button"
            disabled={resolving || !urlInput.trim() || !canControl}
            onClick={() => void resolveAndDispatch('play')}
            className="btn-primary px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5"
          >
            {resolving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5 fill-current" />}
            <span>{t('playNow')}</span>
          </button>

          <button
            id="media-queue-btn"
            type="button"
            disabled={resolving || !urlInput.trim()}
            onClick={() => void resolveAndDispatch('queue')}
            className="btn-ghost px-3 py-2 rounded-lg text-xs font-medium inline-flex items-center gap-1.5"
            title={t('addToQueue')}
          >
            <ListPlus className="w-3.5 h-3.5" />
            <span className="hidden md:inline">{t('addToQueue')}</span>
          </button>

          <button
            type="button"
            onClick={() => setSearchOpen((v) => !v)}
            className={`px-3 py-2 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 border transition ${
              searchOpen
                ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                : 'border-[var(--border-hairline)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)]'
            }`}
            title={t('searchYouTube')}
          >
            <Search className="w-3.5 h-3.5" />
            <span className="hidden lg:inline">{t('searchYouTube')}</span>
          </button>

          <button
            type="button"
            disabled={!canControl}
            onClick={() => localFileInputRef.current?.click()}
            className="btn-ghost px-3 py-2 rounded-lg text-xs font-medium inline-flex items-center gap-1.5"
            title={t('localFile')}
          >
            <FolderOpen className="w-3.5 h-3.5" />
            <span className="hidden xl:inline">{t('localFile')}</span>
          </button>
          <input
            ref={localFileInputRef}
            type="file"
            accept="video/*,audio/*"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) onSelectLocalFile(file);
              e.target.value = '';
            }}
          />

          {supportsSubtitles && (
            <>
              <button
                type="button"
                onClick={() => subtitleInputRef.current?.click()}
                className="btn-ghost px-3 py-2 rounded-lg text-xs font-medium inline-flex items-center gap-1.5"
                title={t('loadSubtitle')}
              >
                <Captions className="w-3.5 h-3.5" />
              </button>
              <input
                ref={subtitleInputRef}
                type="file"
                accept=".vtt,.srt"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) onSelectSubtitleFile(file);
                  e.target.value = '';
                }}
              />
            </>
          )}

          {isScreenSharing ? (
            <button
              type="button"
              onClick={onStopScreenShare}
              className="px-3 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 bg-[var(--danger)] text-white"
            >
              <Square className="w-3.5 h-3.5 fill-current" />
              <span>{t('stopScreenShare')}</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={!canControl}
              onClick={onStartScreenShare}
              className="btn-ghost px-3 py-2 rounded-lg text-xs font-medium inline-flex items-center gap-1.5"
              title={t('screenShare')}
            >
              <MonitorUp className="w-3.5 h-3.5 text-[var(--accent)]" />
              <span className="hidden xl:inline">{t('screenShare')}</span>
            </button>
          )}
        </div>
      </div>

      {/* Expandable YouTube Search Drawer */}
      {searchOpen && (
        <div className="surface-elevated rounded-xl p-3 space-y-3">
          <form onSubmit={handleSearch} className="flex gap-2">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t('searchPlaceholder')}
              className="input-field flex-1 rounded-lg px-3 py-2 text-sm"
              autoFocus
            />
            <button type="submit" disabled={searching} className="btn-primary px-4 py-2 rounded-lg text-xs font-semibold">
              {searching ? t('searching') : t('searchYouTube')}
            </button>
            <button
              type="button"
              onClick={() => setSearchOpen(false)}
              className="btn-ghost p-2 rounded-lg"
              aria-label="Close search"
            >
              <X className="w-4 h-4" />
            </button>
          </form>

          {searchResults.length > 0 && (
            <div className="grid sm:grid-cols-2 gap-2 max-h-72 overflow-y-auto pr-1">
              {searchResults.map((item) => (
                <div
                  key={item.id}
                  className="flex gap-2.5 p-2 rounded-lg bg-[var(--bg-base)] border border-[var(--border-hairline)] hover:border-[var(--border-strong)] transition"
                >
                  <div className="relative w-24 h-14 rounded-md overflow-hidden shrink-0 bg-black">
                    <img src={item.thumbnail} alt="" className="w-full h-full object-cover" loading="lazy" />
                    {item.duration && (
                      <span className="absolute bottom-1 right-1 px-1 py-0.5 rounded bg-black/80 text-[10px] font-mono-code text-white">
                        {item.duration}
                      </span>
                    )}
                  </div>
                  <div className="flex-1 min-w-0 flex flex-col justify-between">
                    <div>
                      <div className="text-xs font-semibold line-clamp-2 leading-snug">{item.title}</div>
                      <div className="text-[11px] text-[var(--ink-muted)] truncate">{item.channel}</div>
                    </div>
                    <div className="flex gap-1.5 mt-1">
                      <button
                        type="button"
                        disabled={!canControl}
                        onClick={() => {
                          onPlayMedia({
                            url: item.url,
                            resolvedUrl: item.url,
                            sourceType: 'youtube',
                            mediaId: item.id,
                            title: item.title,
                            thumbnail: item.thumbnail,
                            channel: item.channel
                          });
                          setSearchOpen(false);
                        }}
                        className="btn-primary px-2 py-0.5 rounded text-[11px] font-semibold"
                      >
                        {t('playNow')}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onQueueMedia({
                            url: item.url,
                            resolvedUrl: item.url,
                            sourceType: 'youtube',
                            mediaId: item.id,
                            title: item.title,
                            thumbnail: item.thumbnail,
                            channel: item.channel
                          });
                          pushToast(`+ ${item.title}`, 'success');
                        }}
                        className="btn-ghost px-2 py-0.5 rounded text-[11px]"
                      >
                        {t('addToQueue')}
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {!searching && searchQuery.trim().length >= 2 && searchResults.length === 0 && (
            <p className="text-xs text-[var(--ink-muted)] text-center py-2">{t('noResults')}</p>
          )}
        </div>
      )}
    </div>
  );
}
