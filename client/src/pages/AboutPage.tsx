import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Hls from 'hls.js';
import { CheckCircle2, Cpu, Radio, Shield, Video, XCircle } from 'lucide-react';
import { detectClientBrowserInfo } from '../lib/identity';
import { BrowserBadge } from '../components/BrowserBadge';
import { useI18n } from '../i18n/I18nContext';

interface HealthInfo {
  status: string;
  version: string;
  activeRooms: number;
  uptimeSec: number;
}

export function AboutPage() {
  const { locale, t } = useI18n();
  const [health, setHealth] = useState<HealthInfo | null>(null);
  const browserInfo = detectClientBrowserInfo();

  useEffect(() => {
    fetch('/api/health')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setHealth(d))
      .catch(() => null);
  }, []);

  const videoEl = typeof document !== 'undefined' ? document.createElement('video') : null;
  const capabilities = [
    { label: 'WebSocket / Socket.IO', supported: typeof WebSocket !== 'undefined' },
    { label: 'WebRTC (Voice / Cam / Screen)', supported: typeof RTCPeerConnection !== 'undefined' },
    { label: 'Screen Capture API', supported: Boolean(navigator.mediaDevices?.getDisplayMedia) },
    { label: 'HLS.js (.m3u8 Streaming)', supported: Hls.isSupported() || Boolean(videoEl?.canPlayType('application/vnd.apple.mpegurl')) },
    { label: 'H.264 / MP4 Codec', supported: Boolean(videoEl?.canPlayType('video/mp4; codecs="avc1.42E01E"')) },
    { label: 'WebM / VP9 Codec', supported: Boolean(videoEl?.canPlayType('video/webm; codecs="vp9"')) }
  ];

  return (
    <main className="max-w-5xl mx-auto px-4 sm:px-6 py-12 space-y-10">
      <div className="space-y-3">
        <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight">
          {locale === 'tr' ? 'FenoW2G v2.0 — Sistem & Mimari' : 'FenoW2G v2.0 — System & Architecture'}
        </h1>
        <p className="text-[var(--ink-secondary)] max-w-2xl leading-relaxed">
          {locale === 'tr'
            ? 'Sıfırdan yeniden tasarlanan sunucu-otoriteli saat senkronizasyonu, SQLite kalıcılığı, SSRF korumalı medya çözümleyici ve birleşik WebRTC ses/görüntü/ekran paylaşımı altyapısı.'
            : 'Rebuilt from the ground up with server-authoritative clock sync, SQLite persistence, SSRF-protected media resolution, and unified WebRTC voice/video/screen sharing.'}
        </p>
      </div>

      {/* Live Browser & Codec Diagnostics */}
      <section className="surface rounded-2xl p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Cpu className="w-5 h-5 text-[var(--accent)]" />
            <h2 className="text-lg font-bold">{t('browserDetectedTitle')}</h2>
          </div>
          <BrowserBadge info={browserInfo} />
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {capabilities.map((cap) => (
            <div
              key={cap.label}
              className="flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-[var(--bg-base)] border border-[var(--border-hairline)] text-sm"
            >
              <span className="text-[var(--ink-secondary)]">{cap.label}</span>
              {cap.supported ? (
                <CheckCircle2 className="w-4 h-4 text-[var(--success)] shrink-0" />
              ) : (
                <XCircle className="w-4 h-4 text-[var(--danger)] shrink-0" />
              )}
            </div>
          ))}
        </div>

        {health && (
          <div className="pt-3 border-t border-[var(--border-hairline)] flex flex-wrap gap-6 text-xs font-mono-code text-[var(--ink-muted)]">
            <span>API: {health.status.toUpperCase()}</span>
            <span>VERSION: v{health.version}</span>
            <span>ACTIVE_ROOMS: {health.activeRooms}</span>
            <span>UPTIME: {health.uptimeSec}s</span>
          </div>
        )}
      </section>

      {/* Architecture pillars */}
      <section className="grid md:grid-cols-3 gap-5">
        <div className="surface rounded-2xl p-5 space-y-2.5">
          <Radio className="w-5 h-5 text-[var(--accent)]" />
          <h3 className="font-bold text-base">
            {locale === 'tr' ? 'Sunucu-Otoriteli Saat' : 'Authoritative Clock Sync'}
          </h3>
          <p className="text-sm text-[var(--ink-secondary)] leading-relaxed">
            {locale === 'tr'
              ? 'İstemciler periyodik RTT ping ile sunucu saat farkını kalibre eder. Oynatma pozisyonu geçen süre ve hız katsayısıyla sunucuda hesaplandığı için odaya sonradan katılanlar tam saniyesine oturur.'
              : 'Clients calibrate server clock offset via periodic RTT pings. Authoritative position accounts for elapsed time and playback rate so late joiners land on the exact frame.'}
          </p>
        </div>

        <div className="surface rounded-2xl p-5 space-y-2.5">
          <Video className="w-5 h-5 text-[var(--accent)]" />
          <h3 className="font-bold text-base">
            {locale === 'tr' ? 'Geniş Medya Desteği' : 'Broad Media Support'}
          </h3>
          <p className="text-sm text-[var(--ink-secondary)] leading-relaxed">
            {locale === 'tr'
              ? 'YouTube (Shorts + arama), HTML5 MP4/WebM, HLS.js (.m3u8), .vtt/.srt altyazılar, Vimeo, Dailymotion, Twitch, Kick, yerel dosya senkronu ve WebRTC tarayıcı sekmesi paylaşımı.'
              : 'YouTube (Shorts + search), HTML5 MP4/WebM, HLS.js (.m3u8), .vtt/.srt subtitles, Vimeo, Dailymotion, Twitch, Kick, local file sync, and WebRTC tab/screen sharing.'}
          </p>
        </div>

        <div className="surface rounded-2xl p-5 space-y-2.5">
          <Shield className="w-5 h-5 text-[var(--accent)]" />
          <h3 className="font-bold text-base">
            {locale === 'tr' ? 'Üretim Güvenliği' : 'Production Security'}
          </h3>
          <p className="text-sm text-[var(--ink-secondary)] leading-relaxed">
            {locale === 'tr'
              ? 'Helmet + CSP başlıkları, Zod şema doğrulama, API ve socket rate-limiting, scrypt parola özetleme ve özel ağ IP adreslerini engelleyen SSRF koruması.'
              : 'Helmet + CSP headers, Zod payload validation, API & socket rate-limiting, scrypt room password hashing, and SSRF protection blocking private network IPs.'}
          </p>
        </div>
      </section>

      <div className="flex justify-center pt-2">
        <Link to="/" className="btn-primary px-6 py-3 rounded-xl text-sm font-bold">
          {t('createRoomBtn')}
        </Link>
      </div>
    </main>
  );
}
