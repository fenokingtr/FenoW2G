import { useCallback, useEffect, useImperativeHandle, useRef, useState, forwardRef } from 'react';
import Hls from 'hls.js';
import {
  FastForward,
  Film,
  FolderOpen,
  Gauge,
  Pause,
  Play,
  Radio,
  Rewind,
  SkipForward,
  Volume2
} from 'lucide-react';
import type { FloatingReaction, PlaybackState } from '@shared/types';
import type { SyncCommandPayload } from '@shared/events';
import { useI18n } from '../../i18n/I18nContext';
import { useTheme } from '../../context/ThemeContext';
import { formatTimecode } from '../../lib/identity';
import { SyncDiagnostics } from './SyncDiagnostics';

declare global {
  interface Window {
    YT?: {
      Player: new (
        element: HTMLElement | string,
        config: {
          videoId: string;
          playerVars?: Record<string, string | number>;
          events?: {
            onReady?: (ev: { target: YTPlayer }) => void;
            onStateChange?: (ev: { data: number; target: YTPlayer }) => void;
            onPlaybackRateChange?: (ev: { data: number; target: YTPlayer }) => void;
          };
        }
      ) => YTPlayer;
      PlayerState: {
        UNSTARTED: number;
        ENDED: number;
        PLAYING: number;
        PAUSED: number;
        BUFFERING: number;
        CUED: number;
      };
    };
    onYouTubeIframeAPIReady?: () => void;
  }
}

interface YTPlayer {
  loadVideoById: (opts: { videoId: string; startSeconds?: number }) => void;
  cueVideoById: (opts: { videoId: string; startSeconds?: number }) => void;
  playVideo: () => void;
  pauseVideo: () => void;
  seekTo: (seconds: number, allowSeekAhead?: boolean) => void;
  setPlaybackRate: (rate: number) => void;
  getPlaybackRate: () => number;
  getCurrentTime: () => number;
  getDuration: () => number;
  getPlayerState: () => number;
  unMute: () => void;
  destroy: () => void;
}

const SPEED_OPTIONS = [0.5, 0.75, 1, 1.25, 1.5, 2];
const QUICK_REACTIONS = ['🔥', '😂', '😱', '❤️', '👏', '🍿'];

let ytApiPromise: Promise<void> | null = null;
function ensureYouTubeApi(): Promise<void> {
  if (window.YT?.Player) return Promise.resolve();
  if (ytApiPromise) return ytApiPromise;
  ytApiPromise = new Promise((resolve) => {
    const existing = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      existing?.();
      resolve();
    };
    const script = document.createElement('script');
    script.src = 'https://www.youtube.com/iframe_api';
    script.async = true;
    document.head.appendChild(script);
  });
  return ytApiPromise;
}

export interface MediaStageHandle {
  seekToSeconds: (seconds: number) => void;
}

interface MediaStageProps {
  playback: PlaybackState | null;
  canControl: boolean;
  connected: boolean;
  rttMs: number;
  clockOffsetMs: number;
  reactions: FloatingReaction[];
  localVideoUrl: string | null;
  subtitleTrack: { url: string; label: string } | null;
  localScreenStream: MediaStream | null;
  remoteScreenStream: MediaStream | null;
  isScreenSharing: boolean;
  onCommand: (cmd: SyncCommandPayload) => void;
  onNextTrack: () => void;
  onResync: () => void;
  onSendReaction: (emoji: string) => void;
  onPickLocalFile: (file: File) => void;
}

export const MediaStage = forwardRef<MediaStageHandle, MediaStageProps>(function MediaStage(
  {
    playback,
    canControl,
    connected,
    rttMs,
    clockOffsetMs,
    reactions,
    localVideoUrl,
    subtitleTrack,
    localScreenStream,
    remoteScreenStream,
    isScreenSharing,
    onCommand,
    onNextTrack,
    onResync,
    onSendReaction,
    onPickLocalFile
  },
  ref
) {
  const { t } = useI18n();
  const { ambientGlow } = useTheme();

  const htmlVideoRef = useRef<HTMLVideoElement | null>(null);
  const screenVideoRef = useRef<HTMLVideoElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);
  const ytMountRef = useRef<HTMLDivElement | null>(null);
  const ytPlayerRef = useRef<YTPlayer | null>(null);
  const ytLoadedVideoIdRef = useRef<string | null>(null);
  const vimeoIframeRef = useRef<HTMLIFrameElement | null>(null);
  const localPickerRef = useRef<HTMLInputElement | null>(null);

  const suppressUntilRef = useRef<number>(0);
  const latestPlaybackRef = useRef<PlaybackState | null>(playback);
  const clockOffsetRef = useRef<number>(clockOffsetMs);
  const canControlRef = useRef<boolean>(canControl);

  latestPlaybackRef.current = playback;
  clockOffsetRef.current = clockOffsetMs;
  canControlRef.current = canControl;

  const [autoplayBlocked, setAutoplayBlocked] = useState(false);
  const [driftMs, setDriftMs] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);

  const suppressRemoteEcho = (ms = 600) => {
    suppressUntilRef.current = Date.now() + ms;
  };

  const isSuppressed = () => Date.now() < suppressUntilRef.current;

  const computeExpectedPosition = useCallback((state: PlaybackState | null): number => {
    if (!state || !state.media) return 0;
    if (state.status !== 'playing') return Math.max(0, state.position);
    const estServerNow = Date.now() + clockOffsetRef.current;
    const elapsedSec = Math.max(0, (estServerNow - state.updatedAt) / 1000);
    return Math.max(0, state.position + elapsedSec * state.playbackRate);
  }, []);

  const media = playback?.media || null;
  const sourceType = media?.sourceType;

  const getPlayerCurrentTime = useCallback((): number => {
    if (sourceType === 'youtube' && ytPlayerRef.current) {
      try {
        return ytPlayerRef.current.getCurrentTime() || 0;
      } catch {
        return 0;
      }
    }
    if ((sourceType === 'direct' || sourceType === 'hls' || sourceType === 'local') && htmlVideoRef.current) {
      return htmlVideoRef.current.currentTime || 0;
    }
    return computeExpectedPosition(latestPlaybackRef.current);
  }, [sourceType, computeExpectedPosition]);

  useImperativeHandle(
    ref,
    () => ({
      seekToSeconds: (seconds: number) => {
        if (!canControlRef.current) return;
        onCommand({ action: 'seek', position: Math.max(0, seconds) });
      }
    }),
    [onCommand]
  );

  // 1. YouTube Player Lifecycle & Remote State Sync
  useEffect(() => {
    if (sourceType !== 'youtube' || !media?.mediaId) {
      if (ytPlayerRef.current) {
        try {
          ytPlayerRef.current.destroy();
        } catch {
          // ignore
        }
        ytPlayerRef.current = null;
        ytLoadedVideoIdRef.current = null;
      }
      return;
    }

    let cancelled = false;
    const targetVideoId = media.mediaId;

    void ensureYouTubeApi().then(() => {
      if (cancelled || !ytMountRef.current || !window.YT?.Player) return;

      const expectedPos = computeExpectedPosition(latestPlaybackRef.current);
      const shouldPlay = latestPlaybackRef.current?.status === 'playing';

      if (ytPlayerRef.current) {
        if (ytLoadedVideoIdRef.current !== targetVideoId) {
          ytLoadedVideoIdRef.current = targetVideoId;
          suppressRemoteEcho(1200);
          if (shouldPlay) {
            ytPlayerRef.current.loadVideoById({ videoId: targetVideoId, startSeconds: expectedPos });
          } else {
            ytPlayerRef.current.cueVideoById({ videoId: targetVideoId, startSeconds: expectedPos });
          }
        }
        return;
      }

      ytMountRef.current.innerHTML = '';
      const hostDiv = document.createElement('div');
      ytMountRef.current.appendChild(hostDiv);
      ytLoadedVideoIdRef.current = targetVideoId;

      suppressRemoteEcho(1500);
      ytPlayerRef.current = new window.YT.Player(hostDiv, {
        videoId: targetVideoId,
        playerVars: {
          autoplay: shouldPlay ? 1 : 0,
          controls: 1,
          rel: 0,
          modestbranding: 1,
          playsinline: 1,
          origin: window.location.origin,
          start: Math.floor(expectedPos)
        },
        events: {
          onReady: (ev) => {
            if (cancelled) return;
            suppressRemoteEcho(1000);
            const state = latestPlaybackRef.current;
            if (state) {
              ev.target.setPlaybackRate(state.playbackRate || 1);
              const pos = computeExpectedPosition(state);
              if (pos > 0.5) ev.target.seekTo(pos, true);
              if (state.status === 'playing') {
                ev.target.playVideo();
                // Check shortly if browser blocked autoplay
                setTimeout(() => {
                  if (latestPlaybackRef.current?.status === 'playing') {
                    const pState = ev.target.getPlayerState?.();
                    if (pState === -1 || pState === 5 || pState === 2) {
                      setAutoplayBlocked(true);
                    }
                  }
                }, 900);
              }
            }
          },
          onStateChange: (ev) => {
            if (cancelled || !window.YT) return;
            const YTState = window.YT.PlayerState;
            if (ev.data === YTState.PLAYING) {
              setAutoplayBlocked(false);
            }
            if (isSuppressed()) return;
            if (!canControlRef.current) {
              // Enforce read-only viewer sync
              const authState = latestPlaybackRef.current;
              if (authState) {
                suppressRemoteEcho(700);
                if (authState.status === 'playing' && ev.data === YTState.PAUSED) ev.target.playVideo();
                if (authState.status === 'paused' && ev.data === YTState.PLAYING) ev.target.pauseVideo();
              }
              return;
            }

            const pos = ev.target.getCurrentTime?.() || 0;
            if (ev.data === YTState.PLAYING) {
              onCommand({ action: 'play', position: pos, playbackRate: ev.target.getPlaybackRate?.() || 1 });
            } else if (ev.data === YTState.PAUSED) {
              onCommand({ action: 'pause', position: pos });
            } else if (ev.data === YTState.ENDED) {
              onCommand({ action: 'ended', position: pos });
            }
          },
          onPlaybackRateChange: (ev) => {
            if (cancelled || isSuppressed() || !canControlRef.current) return;
            onCommand({
              action: 'rate',
              position: ev.target.getCurrentTime?.() || 0,
              playbackRate: ev.data
            });
          }
        }
      });
    });

    return () => {
      cancelled = true;
    };
  }, [sourceType, media?.mediaId, computeExpectedPosition, onCommand]);

  // 2. HTML5 / HLS / Local File Source Attachment
  useEffect(() => {
    const videoEl = htmlVideoRef.current;
    if (!videoEl) return;

    if (hlsRef.current) {
      hlsRef.current.destroy();
      hlsRef.current = null;
    }

    if (sourceType !== 'direct' && sourceType !== 'hls' && sourceType !== 'local') {
      videoEl.removeAttribute('src');
      videoEl.load();
      return;
    }

    const playableSrc = sourceType === 'local' ? localVideoUrl : media?.resolvedUrl || media?.url;
    if (!playableSrc) {
      videoEl.removeAttribute('src');
      return;
    }

    suppressRemoteEcho(1000);
    if (sourceType === 'hls' && Hls.isSupported()) {
      const hls = new Hls({ enableWorker: true, lowLatencyMode: true });
      hlsRef.current = hls;
      hls.loadSource(playableSrc);
      hls.attachMedia(videoEl);
    } else {
      videoEl.src = playableSrc;
      videoEl.load();
    }

    return () => {
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
    };
  }, [sourceType, media?.resolvedUrl, media?.url, localVideoUrl]);

  // 3. Apply Remote Playback State Changes to Active Engine
  useEffect(() => {
    if (!playback || !playback.media) return;
    const expectedPos = computeExpectedPosition(playback);

    if (playback.media.sourceType === 'youtube' && ytPlayerRef.current) {
      const p = ytPlayerRef.current;
      try {
        suppressRemoteEcho(700);
        if (Math.abs((p.getPlaybackRate?.() || 1) - playback.playbackRate) > 0.05) {
          p.setPlaybackRate(playback.playbackRate);
        }
        const cur = p.getCurrentTime?.() || 0;
        if (Math.abs(cur - expectedPos) > 1.1) {
          p.seekTo(expectedPos, true);
        }
        const pState = p.getPlayerState?.();
        if (playback.status === 'playing' && pState !== 1 && pState !== 3) {
          p.playVideo();
        } else if (playback.status === 'paused' && pState === 1) {
          p.pauseVideo();
        }
      } catch {
        // player initializing
      }
    } else if (
      (playback.media.sourceType === 'direct' ||
        playback.media.sourceType === 'hls' ||
        playback.media.sourceType === 'local') &&
      htmlVideoRef.current
    ) {
      const v = htmlVideoRef.current;
      suppressRemoteEcho(700);
      if (Math.abs(v.playbackRate - playback.playbackRate) > 0.05) {
        v.playbackRate = playback.playbackRate;
      }
      if (Number.isFinite(v.duration) && Math.abs(v.currentTime - expectedPos) > 0.9) {
        v.currentTime = expectedPos;
      }
      if (playback.status === 'playing' && v.paused) {
        v.play()
          .then(() => setAutoplayBlocked(false))
          .catch(() => setAutoplayBlocked(true));
      } else if (playback.status === 'paused' && !v.paused) {
        v.pause();
      }
    } else if (playback.media.sourceType === 'vimeo' && vimeoIframeRef.current?.contentWindow) {
      const win = vimeoIframeRef.current.contentWindow;
      win.postMessage(JSON.stringify({ method: 'setCurrentTime', value: expectedPos }), '*');
      win.postMessage(JSON.stringify({ method: playback.status === 'playing' ? 'play' : 'pause' }), '*');
    }
  }, [playback, computeExpectedPosition]);

  // 4. WebRTC Screen Share Stream Binding
  useEffect(() => {
    const el = screenVideoRef.current;
    if (!el) return;
    const stream = isScreenSharing ? localScreenStream : remoteScreenStream;
    el.srcObject = stream || null;
    if (stream) {
      el.play().catch(() => setAutoplayBlocked(true));
    }
  }, [isScreenSharing, localScreenStream, remoteScreenStream, sourceType]);

  // 5. Continuous Drift Monitor & Timecode Ticker
  useEffect(() => {
    const timer = setInterval(() => {
      const state = latestPlaybackRef.current;
      if (!state || !state.media) {
        setDriftMs(0);
        setCurrentTime(0);
        setDuration(0);
        return;
      }

      const expected = computeExpectedPosition(state);
      let actual = expected;
      let dur = state.media.duration || 0;

      if (state.media.sourceType === 'youtube' && ytPlayerRef.current) {
        try {
          actual = ytPlayerRef.current.getCurrentTime?.() || 0;
          dur = ytPlayerRef.current.getDuration?.() || dur;
          const diffSec = Math.abs(actual - expected);
          setDriftMs(diffSec * 1000);
          if (state.status === 'playing' && diffSec > 1.5 && ytPlayerRef.current.getPlayerState?.() === 1) {
            suppressRemoteEcho(650);
            ytPlayerRef.current.seekTo(expected, true);
          }
        } catch {
          // ignore
        }
      } else if (
        (state.media.sourceType === 'direct' ||
          state.media.sourceType === 'hls' ||
          state.media.sourceType === 'local') &&
        htmlVideoRef.current
      ) {
        actual = htmlVideoRef.current.currentTime || 0;
        dur = Number.isFinite(htmlVideoRef.current.duration) ? htmlVideoRef.current.duration : dur;
        const diffSec = Math.abs(actual - expected);
        setDriftMs(diffSec * 1000);
        if (state.status === 'playing' && diffSec > 1.25 && !htmlVideoRef.current.paused) {
          suppressRemoteEcho(650);
          htmlVideoRef.current.currentTime = expected;
        }
      } else {
        setDriftMs(0);
      }

      setCurrentTime(actual);
      setDuration(dur);
    }, 1000);

    return () => clearInterval(timer);
  }, [computeExpectedPosition]);

  const handleUnblockAutoplay = () => {
    const state = latestPlaybackRef.current;
    const expected = computeExpectedPosition(state);
    suppressRemoteEcho(800);
    if (sourceType === 'youtube' && ytPlayerRef.current) {
      ytPlayerRef.current.unMute();
      ytPlayerRef.current.seekTo(expected, true);
      ytPlayerRef.current.playVideo();
    } else if (htmlVideoRef.current) {
      htmlVideoRef.current.muted = false;
      htmlVideoRef.current.currentTime = expected;
      void htmlVideoRef.current.play();
    } else if (screenVideoRef.current) {
      screenVideoRef.current.muted = isScreenSharing;
      void screenVideoRef.current.play();
    }
    setAutoplayBlocked(false);
  };

  const togglePlayPause = () => {
    if (!canControl || !playback?.media) return;
    const pos = getPlayerCurrentTime();
    if (playback.status === 'playing') {
      onCommand({ action: 'pause', position: pos });
    } else {
      onCommand({ action: 'play', position: pos, playbackRate: playback.playbackRate });
    }
  };

  const seekDelta = (deltaSec: number) => {
    if (!canControl || !playback?.media) return;
    const pos = Math.max(0, getPlayerCurrentTime() + deltaSec);
    onCommand({ action: 'seek', position: pos });
  };

  const changeSpeed = (rate: number) => {
    if (!canControl || !playback?.media) return;
    onCommand({ action: 'rate', position: getPlayerCurrentTime(), playbackRate: rate });
  };

  const getEmbedSrc = (): string | null => {
    if (!media) return null;
    if (media.sourceType === 'twitch' && media.mediaId) {
      const [kind, id] = media.mediaId.split(':');
      const host = window.location.hostname || 'localhost';
      return kind === 'video'
        ? `https://player.twitch.tv/?video=${id}&parent=${host}`
        : `https://player.twitch.tv/?channel=${id}&parent=${host}`;
    }
    if (media.sourceType === 'vimeo' || media.sourceType === 'dailymotion' || media.sourceType === 'kick' || media.sourceType === 'iframe') {
      return media.resolvedUrl || media.url;
    }
    return null;
  };

  const embedSrc = getEmbedSrc();

  return (
    <div className="space-y-3">
      {/* Main 16:9 Cinema Stage */}
      <div className={ambientGlow ? 'cinema-ambient' : ''}>
        <div className="relative z-10 w-full aspect-video max-h-[calc(100vh-255px)] rounded-2xl overflow-hidden bg-black border border-[var(--border-hairline)] shadow-2xl">
          {/* Empty Stage */}
          {!media && (
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center p-6 bg-gradient-to-b from-[#11131a] to-[#08090c]">
              <div className="w-14 h-14 rounded-2xl bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center mb-4">
                <Film className="w-7 h-7" />
              </div>
              <h3 className="text-lg font-bold text-white mb-1.5">{t('emptyStageTitle')}</h3>
              <p className="text-sm text-zinc-400 max-w-md leading-relaxed">{t('emptyStageSubtitle')}</p>
            </div>
          )}

          {/* YouTube Mount */}
          <div
            ref={ytMountRef}
            className={`w-full h-full [&>iframe]:w-full [&>iframe]:h-full ${sourceType === 'youtube' ? 'block' : 'hidden'}`}
          />

          {/* HTML5 / HLS / Local File Video */}
          <video
            ref={htmlVideoRef}
            controls
            playsInline
            crossOrigin="anonymous"
            className={`w-full h-full object-contain bg-black ${
              (sourceType === 'direct' || sourceType === 'hls' || (sourceType === 'local' && localVideoUrl))
                ? 'block'
                : 'hidden'
            }`}
            onPlay={(e) => {
              setAutoplayBlocked(false);
              if (isSuppressed()) return;
              if (!canControlRef.current) {
                if (latestPlaybackRef.current?.status === 'paused') {
                  suppressRemoteEcho(400);
                  e.currentTarget.pause();
                }
                return;
              }
              onCommand({ action: 'play', position: e.currentTarget.currentTime, playbackRate: e.currentTarget.playbackRate });
            }}
            onPause={(e) => {
              if (isSuppressed()) return;
              if (!canControlRef.current) {
                if (latestPlaybackRef.current?.status === 'playing') {
                  suppressRemoteEcho(400);
                  void e.currentTarget.play();
                }
                return;
              }
              onCommand({ action: 'pause', position: e.currentTarget.currentTime });
            }}
            onSeeked={(e) => {
              if (isSuppressed() || !canControlRef.current) return;
              onCommand({ action: 'seek', position: e.currentTarget.currentTime });
            }}
            onRateChange={(e) => {
              if (isSuppressed() || !canControlRef.current) return;
              onCommand({ action: 'rate', position: e.currentTarget.currentTime, playbackRate: e.currentTarget.playbackRate });
            }}
            onEnded={(e) => {
              if (!canControlRef.current) return;
              onCommand({ action: 'ended', position: e.currentTarget.currentTime });
            }}
          >
            {subtitleTrack && (
              <track kind="subtitles" src={subtitleTrack.url} label={subtitleTrack.label} default />
            )}
          </video>

          {/* Local File Picker Prompt for Other Peers */}
          {sourceType === 'local' && !localVideoUrl && (
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center p-6 bg-zinc-950/95">
              <FolderOpen className="w-10 h-10 text-[var(--accent)] mb-3" />
              <div className="text-base font-bold text-white mb-1">{media?.title}</div>
              <p className="text-sm text-zinc-400 max-w-md mb-4">{t('localFileHint')}</p>
              <button
                type="button"
                onClick={() => localPickerRef.current?.click()}
                className="btn-primary px-5 py-2.5 rounded-xl text-sm font-semibold inline-flex items-center gap-2"
              >
                <FolderOpen className="w-4 h-4" />
                <span>{t('selectLocalFileBtn')}</span>
              </button>
              <input
                ref={localPickerRef}
                type="file"
                accept="video/*,audio/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) onPickLocalFile(file);
                }}
              />
            </div>
          )}

          {/* WebRTC Screen / Tab Share */}
          {sourceType === 'screenshare' && (
            <div className="absolute inset-0 bg-black">
              <video
                ref={screenVideoRef}
                autoPlay
                playsInline
                controls
                muted={isScreenSharing}
                className="w-full h-full object-contain"
              />
              <div className="absolute top-3 left-3 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-red-600/90 text-white text-[11px] font-bold tracking-wide">
                <Radio className="w-3 h-3 animate-pulse" />
                <span>{t('screenShareLive')}</span>
              </div>
              {!isScreenSharing && !remoteScreenStream && (
                <div className="absolute inset-0 flex items-center justify-center bg-black/70 text-zinc-300 text-sm">
                  {t('waitingForStream')}
                </div>
              )}
            </div>
          )}

          {/* External Platform Iframe (Vimeo, Dailymotion, Twitch, Kick, Public Embed) */}
          {embedSrc && (
            <iframe
              ref={media?.sourceType === 'vimeo' ? vimeoIframeRef : undefined}
              src={embedSrc}
              title={media?.title || 'Embedded Video'}
              className="w-full h-full border-0"
              allow="autoplay; fullscreen; picture-in-picture; encrypted-media"
              allowFullScreen
            />
          )}

          {/* Floating Stage Reactions Layer */}
          <div className="pointer-events-none absolute inset-0 overflow-hidden z-20" aria-hidden="true">
            {reactions.map((rx) => (
              <div
                key={rx.id}
                className="animate-reaction-float absolute bottom-8 flex flex-col items-center"
                style={{ left: `${rx.x}%` }}
              >
                <span className="text-3xl drop-shadow-lg">{rx.emoji}</span>
                <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-black/70 text-white mt-0.5">
                  {rx.senderName}
                </span>
              </div>
            ))}
          </div>

          {/* Autoplay Blocked Recovery Overlay */}
          {autoplayBlocked && media && (
            <div className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-black/80 backdrop-blur-sm p-6 text-center">
              <div className="w-12 h-12 rounded-full bg-[var(--accent)]/20 text-[var(--accent)] flex items-center justify-center mb-3">
                <Volume2 className="w-6 h-6" />
              </div>
              <h4 className="text-base font-bold text-white mb-1">{t('autoplayBlockedTitle')}</h4>
              <p className="text-xs text-zinc-300 max-w-sm mb-4">{t('autoplayBlockedDesc')}</p>
              <button
                type="button"
                onClick={handleUnblockAutoplay}
                className="btn-primary px-5 py-2.5 rounded-xl text-sm font-bold inline-flex items-center gap-2"
              >
                <Play className="w-4 h-4 fill-current" />
                <span>{t('autoplayUnblockBtn')}</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Synchronized Control Deck + Diagnostics + Quick Reactions */}
      <div className="surface rounded-xl px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={!canControl || !media || sourceType === 'screenshare'}
            onClick={togglePlayPause}
            className="btn-primary w-9 h-9 rounded-lg flex items-center justify-center"
            aria-label={playback?.status === 'playing' ? 'Pause' : 'Play'}
          >
            {playback?.status === 'playing' ? (
              <Pause className="w-4 h-4 fill-current" />
            ) : (
              <Play className="w-4 h-4 fill-current ml-0.5" />
            )}
          </button>

          <button
            type="button"
            disabled={!canControl || !media || sourceType === 'screenshare'}
            onClick={() => seekDelta(-10)}
            className="btn-ghost p-2 rounded-lg"
            title="-10s"
          >
            <Rewind className="w-4 h-4" />
          </button>

          <button
            type="button"
            disabled={!canControl || !media || sourceType === 'screenshare'}
            onClick={() => seekDelta(10)}
            className="btn-ghost p-2 rounded-lg"
            title="+10s"
          >
            <FastForward className="w-4 h-4" />
          </button>

          <button
            type="button"
            disabled={!canControl}
            onClick={onNextTrack}
            className="btn-ghost p-2 rounded-lg"
            title={t('nextTrack')}
          >
            <SkipForward className="w-4 h-4" />
          </button>

          {media && (
            <span className="font-mono-code text-xs text-[var(--ink-secondary)] px-1.5">
              {formatTimecode(currentTime)}
              {duration > 0 ? ` / ${formatTimecode(duration)}` : ''}
            </span>
          )}

          {/* Playback Speed */}
          <div className="inline-flex items-center gap-1 pl-2 border-l border-[var(--border-hairline)]">
            <Gauge className="w-3.5 h-3.5 text-[var(--ink-muted)]" />
            <select
              aria-label="Playback Speed"
              disabled={!canControl || !media}
              value={playback?.playbackRate || 1}
              onChange={(e) => changeSpeed(Number(e.target.value))}
              className="bg-transparent text-xs font-mono-code text-[var(--ink-primary)] focus:outline-none cursor-pointer"
            >
              {SPEED_OPTIONS.map((rate) => (
                <option key={rate} value={rate} className="bg-[#111318] text-white">
                  {rate}x
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Quick Floating Reactions */}
        <div className="flex items-center gap-1">
          {QUICK_REACTIONS.map((emoji) => (
            <button
              key={emoji}
              type="button"
              onClick={() => onSendReaction(emoji)}
              className="w-8 h-8 rounded-lg hover:bg-[var(--bg-subtle)] transition text-base flex items-center justify-center active:scale-125"
              title={`Send ${emoji}`}
            >
              {emoji}
            </button>
          ))}
        </div>

        <SyncDiagnostics
          connected={connected}
          rttMs={rttMs}
          driftMs={driftMs}
          clockOffsetMs={clockOffsetMs}
          onResync={onResync}
        />
      </div>

      {/* Currently Playing Title Bar */}
      {media && (
        <div className="flex items-center justify-between gap-3 px-1">
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-bold truncate text-[var(--ink-primary)]">{media.title}</h2>
            <p className="text-xs text-[var(--ink-muted)] truncate">
              <span className="uppercase font-mono-code text-[11px] text-[var(--accent)] mr-2">{media.sourceType}</span>
              {media.channel ? `${media.channel} · ` : ''}
              {media.addedBy}
            </p>
          </div>
        </div>
      )}
    </div>
  );
});
