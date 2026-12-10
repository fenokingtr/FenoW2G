import dns from 'node:dns/promises';
import net from 'node:net';
import * as cheerio from 'cheerio';
import type { MediaSourceType, ResolvedMediaResponse, YouTubeSearchResult } from '../../shared/types.js';
import { config } from '../config.js';

const FETCH_TIMEOUT_MS = 6500;
const MAX_HTML_BYTES = 1_500_000;

export function isPrivateOrReservedIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true; // link-local / cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
    if (a >= 224) return true; // multicast / reserved
    return false;
  }
  if (net.isIPv6(ip)) {
    const normalized = ip.toLowerCase();
    if (
      normalized === '::1' ||
      normalized === '::' ||
      normalized.startsWith('fc') ||
      normalized.startsWith('fd') ||
      normalized.startsWith('fe80') ||
      normalized.startsWith('::ffff:127.') ||
      normalized.startsWith('::ffff:10.') ||
      normalized.startsWith('::ffff:192.168.') ||
      normalized.startsWith('::ffff:169.254.')
    ) {
      return true;
    }
    return false;
  }
  return true;
}

export async function assertSafePublicUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('INVALID_URL');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('UNSUPPORTED_PROTOCOL');
  }

  const host = parsed.hostname.toLowerCase();
  if (host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) {
    throw new Error('PRIVATE_HOST_BLOCKED');
  }

  if (net.isIP(host)) {
    if (isPrivateOrReservedIp(host)) {
      throw new Error('PRIVATE_HOST_BLOCKED');
    }
    return parsed;
  }

  try {
    const records = await dns.lookup(host, { all: true });
    if (!records.length || records.some((r) => isPrivateOrReservedIp(r.address))) {
      throw new Error('PRIVATE_HOST_BLOCKED');
    }
  } catch (err) {
    if (err instanceof Error && err.message === 'PRIVATE_HOST_BLOCKED') {
      throw err;
    }
    // DNS lookup can fail offline; fail safe for outbound fetches
    throw new Error('DNS_RESOLUTION_FAILED');
  }

  return parsed;
}

export function extractYouTubeVideoId(rawUrl: string): string | null {
  try {
    const url = new URL(rawUrl);
    const host = url.hostname.replace(/^www\./, '').toLowerCase();
    if (host === 'youtu.be') {
      const id = url.pathname.split('/').filter(Boolean)[0];
      return id && /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : null;
    }
    if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'music.youtube.com' || host === 'youtube-nocookie.com') {
      const v = url.searchParams.get('v');
      if (v && /^[a-zA-Z0-9_-]{11}$/.test(v)) return v;
      const segments = url.pathname.split('/').filter(Boolean);
      if (segments.length >= 2 && ['embed', 'shorts', 'live', 'v'].includes(segments[0])) {
        const candidate = segments[1];
        return /^[a-zA-Z0-9_-]{11}$/.test(candidate) ? candidate : null;
      }
    }
  } catch {
    // Also allow bare 11-char YouTube IDs if explicitly passed
  }
  return null;
}

export function extractVimeoId(rawUrl: string): string | null {
  try {
    const url = new URL(rawUrl);
    const host = url.hostname.replace(/^www\./, '').toLowerCase();
    if (host === 'vimeo.com' || host === 'player.vimeo.com') {
      const match = url.pathname.match(/\/(?:video\/)?(\d+)/);
      return match ? match[1] : null;
    }
  } catch {
    return null;
  }
  return null;
}

export function extractDailymotionId(rawUrl: string): string | null {
  try {
    const url = new URL(rawUrl);
    const host = url.hostname.replace(/^www\./, '').toLowerCase();
    if (host === 'dailymotion.com' || host === 'geo.dailymotion.com') {
      const match = url.pathname.match(/\/(?:embed\/)?video\/([a-zA-Z0-9]+)/);
      return match ? match[1] : null;
    }
    if (host === 'dai.ly') {
      const id = url.pathname.split('/').filter(Boolean)[0];
      return id || null;
    }
  } catch {
    return null;
  }
  return null;
}

export function extractTwitchTarget(rawUrl: string): { type: 'channel' | 'video'; id: string } | null {
  try {
    const url = new URL(rawUrl);
    const host = url.hostname.replace(/^www\./, '').toLowerCase();
    if (host === 'twitch.tv' || host === 'm.twitch.tv') {
      const segments = url.pathname.split('/').filter(Boolean);
      if (segments[0] === 'videos' && segments[1] && /^\d+$/.test(segments[1])) {
        return { type: 'video', id: segments[1] };
      }
      if (segments[0] && /^[a-zA-Z0-9_]{2,32}$/.test(segments[0])) {
        return { type: 'channel', id: segments[0] };
      }
    }
  } catch {
    return null;
  }
  return null;
}

export function extractKickChannel(rawUrl: string): string | null {
  try {
    const url = new URL(rawUrl);
    const host = url.hostname.replace(/^www\./, '').toLowerCase();
    if (host === 'kick.com' || host === 'player.kick.com') {
      const seg = url.pathname.split('/').filter(Boolean)[0];
      return seg && /^[a-zA-Z0-9_-]{2,40}$/.test(seg) ? seg : null;
    }
  } catch {
    return null;
  }
  return null;
}

export function detectDirectOrHls(rawUrl: string): MediaSourceType | null {
  try {
    const url = new URL(rawUrl);
    const pathname = url.pathname.toLowerCase();
    if (pathname.endsWith('.m3u8')) return 'hls';
    if (/\.(mp4|webm|ogg|ogv|mov|m4v)$/.test(pathname)) return 'direct';
  } catch {
    return null;
  }
  return null;
}

export function parseKnownMediaUrl(rawUrl: string): ResolvedMediaResponse | null {
  const trimmed = rawUrl.trim();
  const ytId = extractYouTubeVideoId(trimmed);
  if (ytId) {
    return {
      url: `https://www.youtube.com/watch?v=${ytId}`,
      resolvedUrl: `https://www.youtube.com/watch?v=${ytId}`,
      sourceType: 'youtube',
      mediaId: ytId,
      title: `YouTube Video (${ytId})`,
      thumbnail: `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`
    };
  }

  const vimeoId = extractVimeoId(trimmed);
  if (vimeoId) {
    return {
      url: trimmed,
      resolvedUrl: `https://player.vimeo.com/video/${vimeoId}?api=1`,
      sourceType: 'vimeo',
      mediaId: vimeoId,
      title: `Vimeo Video (${vimeoId})`
    };
  }

  const dmId = extractDailymotionId(trimmed);
  if (dmId) {
    return {
      url: trimmed,
      resolvedUrl: `https://geo.dailymotion.com/player.html?video=${dmId}`,
      sourceType: 'dailymotion',
      mediaId: dmId,
      title: `Dailymotion Video (${dmId})`
    };
  }

  const twitch = extractTwitchTarget(trimmed);
  if (twitch) {
    return {
      url: trimmed,
      resolvedUrl: trimmed,
      sourceType: 'twitch',
      mediaId: `${twitch.type}:${twitch.id}`,
      title: twitch.type === 'channel' ? `Twitch: ${twitch.id}` : `Twitch VOD #${twitch.id}`
    };
  }

  const kick = extractKickChannel(trimmed);
  if (kick) {
    return {
      url: trimmed,
      resolvedUrl: `https://player.kick.com/${kick}`,
      sourceType: 'kick',
      mediaId: kick,
      title: `Kick: ${kick}`
    };
  }

  const directOrHls = detectDirectOrHls(trimmed);
  if (directOrHls) {
    const parsed = new URL(trimmed);
    const filename = decodeURIComponent(parsed.pathname.split('/').pop() || 'Video');
    return {
      url: trimmed,
      resolvedUrl: trimmed,
      sourceType: directOrHls,
      title: filename
    };
  }

  return null;
}

async function fetchWithTimeout(url: string, accept = '*/*'): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    return await fetch(url, {
      signal: controller.signal,
      redirect: 'follow',
      headers: {
        'User-Agent': 'FenoW2G/2.0 (Public Media Metadata Resolver)',
        Accept: accept
      }
    });
  } finally {
    clearTimeout(timer);
  }
}

async function enrichYouTubeOEmbed(base: ResolvedMediaResponse): Promise<ResolvedMediaResponse> {
  try {
    const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(base.url)}&format=json`;
    const res = await fetchWithTimeout(oembedUrl, 'application/json');
    if (!res.ok) return base;
    const data = (await res.json()) as { title?: string; author_name?: string; thumbnail_url?: string };
    return {
      ...base,
      title: data.title || base.title,
      channel: data.author_name || base.channel,
      thumbnail: data.thumbnail_url || base.thumbnail
    };
  } catch {
    return base;
  }
}

async function enrichVimeoOEmbed(base: ResolvedMediaResponse): Promise<ResolvedMediaResponse> {
  try {
    const oembedUrl = `https://vimeo.com/api/oembed.json?url=${encodeURIComponent(base.url)}`;
    const res = await fetchWithTimeout(oembedUrl, 'application/json');
    if (!res.ok) return base;
    const data = (await res.json()) as {
      title?: string;
      author_name?: string;
      thumbnail_url?: string;
      duration?: number;
    };
    return {
      ...base,
      title: data.title || base.title,
      channel: data.author_name,
      thumbnail: data.thumbnail_url,
      duration: data.duration
    };
  } catch {
    return base;
  }
}

/**
 * Standards-based public web page media resolver (SSRF protected).
 * Inspects content-type, HTML5 <video>/<source>, OpenGraph og:video,
 * and standard public embed iframes without bypassing anti-bot or DRM controls.
 */
export async function resolveMediaUrl(rawUrl: string): Promise<ResolvedMediaResponse> {
  const trimmed = rawUrl.trim();
  if (!trimmed) throw new Error('EMPTY_URL');

  const known = parseKnownMediaUrl(trimmed);
  if (known) {
    if (known.sourceType === 'youtube') return enrichYouTubeOEmbed(known);
    if (known.sourceType === 'vimeo') return enrichVimeoOEmbed(known);
    return known;
  }

  const parsedUrl = await assertSafePublicUrl(trimmed);

  const response = await fetchWithTimeout(parsedUrl.toString(), 'text/html,application/xhtml+xml,*/*');
  if (!response.ok) {
    if (response.status === 403 || response.status === 429 || response.status === 503) {
      throw new Error('SITE_BLOCKED_USE_SCREENSHARE');
    }
    throw new Error(`HTTP_${response.status}`);
  }

  const contentType = (response.headers.get('content-type') || '').toLowerCase();
  if (contentType.includes('application/vnd.apple.mpegurl') || contentType.includes('application/x-mpegurl')) {
    return {
      url: trimmed,
      resolvedUrl: response.url || trimmed,
      sourceType: 'hls',
      title: decodeURIComponent(parsedUrl.pathname.split('/').pop() || parsedUrl.hostname)
    };
  }

  if (contentType.startsWith('video/')) {
    return {
      url: trimmed,
      resolvedUrl: response.url || trimmed,
      sourceType: 'direct',
      title: decodeURIComponent(parsedUrl.pathname.split('/').pop() || parsedUrl.hostname)
    };
  }

  if (!contentType.includes('text/html') && !contentType.includes('application/xhtml+xml')) {
    throw new Error('NO_PLAYABLE_MEDIA_FOUND');
  }

  const buffer = await response.arrayBuffer();
  const html = Buffer.from(buffer.slice(0, MAX_HTML_BYTES)).toString('utf8');
  const $ = cheerio.load(html);
  const pageTitle =
    $('meta[property="og:title"]').attr('content')?.trim() ||
    $('title').first().text().trim() ||
    parsedUrl.hostname;
  const pageThumb = $('meta[property="og:image"]').attr('content')?.trim();

  const absolutize = (candidate?: string | null): string | null => {
    if (!candidate) return null;
    try {
      const u = new URL(candidate.trim(), parsedUrl.toString());
      if (u.protocol === 'http:' || u.protocol === 'https:') return u.toString();
      return null;
    } catch {
      return null;
    }
  };

  // 1. Check HTML5 <video> / <source>
  const videoCandidates: string[] = [];
  $('video source[src], video[src]').each((_, el) => {
    const src = absolutize($(el).attr('src'));
    if (src) videoCandidates.push(src);
  });

  // 2. Check OpenGraph og:video:secure_url / og:video:url / og:video
  const ogVideo = absolutize(
    $('meta[property="og:video:secure_url"]').attr('content') ||
      $('meta[property="og:video:url"]').attr('content') ||
      $('meta[property="og:video"]').attr('content')
  );
  if (ogVideo) videoCandidates.push(ogVideo);

  for (const candidate of videoCandidates) {
    const recognized = parseKnownMediaUrl(candidate);
    if (recognized) {
      return {
        ...recognized,
        title: recognized.title.startsWith('YouTube Video') || recognized.title.startsWith('Vimeo') ? pageTitle : recognized.title,
        thumbnail: recognized.thumbnail || absolutize(pageThumb) || undefined
      };
    }
    if (/\.(m3u8)(\?|$)/i.test(candidate)) {
      return {
        url: trimmed,
        resolvedUrl: candidate,
        sourceType: 'hls',
        title: pageTitle,
        thumbnail: absolutize(pageThumb) || undefined
      };
    }
    if (/\.(mp4|webm|ogg|mov|m4v)(\?|$)/i.test(candidate)) {
      return {
        url: trimmed,
        resolvedUrl: candidate,
        sourceType: 'direct',
        title: pageTitle,
        thumbnail: absolutize(pageThumb) || undefined
      };
    }
  }

  // 3. Check embedded iframes pointing to known video platforms
  let fallbackIframe: string | null = null;
  $('iframe[src]').each((_, el) => {
    const src = absolutize($(el).attr('src'));
    if (!src) return;
    if (!fallbackIframe) fallbackIframe = src;
    const recognized = parseKnownMediaUrl(src);
    if (recognized && !videoCandidates.includes(src)) {
      videoCandidates.unshift(src);
    }
  });

  if (videoCandidates.length > 0) {
    const first = videoCandidates[0];
    const recognized = parseKnownMediaUrl(first);
    if (recognized) {
      return {
        ...recognized,
        title: pageTitle,
        thumbnail: recognized.thumbnail || absolutize(pageThumb) || undefined
      };
    }
  }

  if (fallbackIframe) {
    return {
      url: trimmed,
      resolvedUrl: fallbackIframe,
      sourceType: 'iframe',
      title: pageTitle,
      thumbnail: absolutize(pageThumb) || undefined,
      note: 'EMBED_SYNC_LIMITED'
    };
  }

  throw new Error('NO_PLAYABLE_MEDIA_FOUND');
}

export async function searchYouTube(query: string, limit = 10): Promise<YouTubeSearchResult[]> {
  const cleanQuery = query.trim();
  if (!cleanQuery) return [];

  // 1. Official YouTube Data API v3 when configured
  if (config.youtubeApiKey) {
    const apiUrl = new URL('https://www.googleapis.com/youtube/v3/search');
    apiUrl.searchParams.set('part', 'snippet');
    apiUrl.searchParams.set('type', 'video');
    apiUrl.searchParams.set('maxResults', String(Math.min(limit, 15)));
    apiUrl.searchParams.set('q', cleanQuery);
    apiUrl.searchParams.set('key', config.youtubeApiKey);

    const res = await fetchWithTimeout(apiUrl.toString(), 'application/json');
    if (res.ok) {
      const json = (await res.json()) as {
        items?: Array<{
          id?: { videoId?: string };
          snippet?: {
            title?: string;
            channelTitle?: string;
            thumbnails?: { high?: { url?: string }; medium?: { url?: string } };
          };
        }>;
      };
      return (json.items || [])
        .filter((item) => item.id?.videoId)
        .map((item) => {
          const id = item.id!.videoId!;
          return {
            id,
            url: `https://www.youtube.com/watch?v=${id}`,
            title: item.snippet?.title || 'YouTube Video',
            channel: item.snippet?.channelTitle || 'YouTube',
            thumbnail:
              item.snippet?.thumbnails?.medium?.url ||
              item.snippet?.thumbnails?.high?.url ||
              `https://i.ytimg.com/vi/${id}/hqdefault.jpg`
          };
        });
    }
  }

  // 2. Fallback: public YouTube search results page initial data JSON
  try {
    const searchUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(cleanQuery)}&hl=en`;
    const res = await fetchWithTimeout(searchUrl, 'text/html');
    if (!res.ok) return [];
    const html = await res.text();
    const match = html.match(/var ytInitialData\s*=\s*(\{[\s\S]*?\});<\/script>/);
    if (!match) return [];
    const data = JSON.parse(match[1]);
    const sections =
      data?.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer?.contents || [];

    const results: YouTubeSearchResult[] = [];
    for (const section of sections) {
      const items = section?.itemSectionRenderer?.contents || [];
      for (const entry of items) {
        const v = entry?.videoRenderer;
        if (!v?.videoId) continue;
        const id: string = v.videoId;
        const title: string =
          v.title?.runs?.map((r: { text?: string }) => r.text || '').join('') || 'YouTube Video';
        const channel: string =
          v.ownerText?.runs?.[0]?.text || v.longBylineText?.runs?.[0]?.text || 'YouTube';
        const duration: string | undefined = v.lengthText?.simpleText;
        const thumbnail: string =
          v.thumbnail?.thumbnails?.slice(-1)?.[0]?.url || `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;

        results.push({
          id,
          url: `https://www.youtube.com/watch?v=${id}`,
          title,
          channel,
          thumbnail,
          duration
        });
        if (results.length >= limit) break;
      }
      if (results.length >= limit) break;
    }
    return results;
  } catch {
    return [];
  }
}
