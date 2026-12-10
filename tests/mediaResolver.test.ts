import { describe, expect, it } from 'vitest';
import {
  assertSafePublicUrl,
  extractDailymotionId,
  extractKickChannel,
  extractTwitchTarget,
  extractVimeoId,
  extractYouTubeVideoId,
  isPrivateOrReservedIp,
  parseKnownMediaUrl
} from '../server/services/mediaResolver.js';
import { srtToVtt } from '../client/src/lib/subtitles.js';

describe('mediaResolver URL parsing & SSRF protection', () => {
  it('parses all YouTube URL formats (watch, youtu.be, shorts, embed, live)', () => {
    expect(extractYouTubeVideoId('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=42s')).toBe('dQw4w9WgXcQ');
    expect(extractYouTubeVideoId('https://youtu.be/dQw4w9WgXcQ?si=abc')).toBe('dQw4w9WgXcQ');
    expect(extractYouTubeVideoId('https://www.youtube.com/shorts/dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
    expect(extractYouTubeVideoId('https://www.youtube.com/embed/dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
    expect(extractYouTubeVideoId('https://www.youtube.com/live/dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
    expect(extractYouTubeVideoId('https://example.com/watch?v=dQw4w9WgXcQ')).toBeNull();
  });

  it('parses Vimeo, Dailymotion, Twitch, Kick, Direct MP4, and HLS .m3u8', () => {
    expect(extractVimeoId('https://vimeo.com/76979871')).toBe('76979871');
    expect(extractDailymotionId('https://www.dailymotion.com/video/x8abc12')).toBe('x8abc12');
    expect(extractDailymotionId('https://dai.ly/x8abc12')).toBe('x8abc12');
    expect(extractTwitchTarget('https://www.twitch.tv/shroud')).toEqual({ type: 'channel', id: 'shroud' });
    expect(extractTwitchTarget('https://www.twitch.tv/videos/123456789')).toEqual({ type: 'video', id: '123456789' });
    expect(extractKickChannel('https://kick.com/xqc')).toBe('xqc');

    expect(parseKnownMediaUrl('https://cdn.example.com/stream/master.m3u8')?.sourceType).toBe('hls');
    expect(parseKnownMediaUrl('https://cdn.example.com/clips/movie.mp4')?.sourceType).toBe('direct');
  });

  it('blocks private/loopback/metadata IPs and unsafe protocols (SSRF protection)', async () => {
    expect(isPrivateOrReservedIp('127.0.0.1')).toBe(true);
    expect(isPrivateOrReservedIp('10.0.0.5')).toBe(true);
    expect(isPrivateOrReservedIp('192.168.1.1')).toBe(true);
    expect(isPrivateOrReservedIp('169.254.169.254')).toBe(true);
    expect(isPrivateOrReservedIp('::1')).toBe(true);
    expect(isPrivateOrReservedIp('8.8.8.8')).toBe(false);

    await expect(assertSafePublicUrl('http://localhost:3000/admin')).rejects.toThrow('PRIVATE_HOST_BLOCKED');
    await expect(assertSafePublicUrl('http://127.0.0.1:8080/secret')).rejects.toThrow('PRIVATE_HOST_BLOCKED');
    await expect(assertSafePublicUrl('http://169.254.169.254/latest/meta-data/')).rejects.toThrow('PRIVATE_HOST_BLOCKED');
    await expect(assertSafePublicUrl('javascript:alert(1)')).rejects.toThrow('UNSUPPORTED_PROTOCOL');
    await expect(assertSafePublicUrl('file:///etc/passwd')).rejects.toThrow('UNSUPPORTED_PROTOCOL');
  });

  it('converts SRT subtitles into valid WebVTT', () => {
    const srt = `1\n00:00:01,500 --> 00:00:04,250\nMerhaba dünya!\n`;
    const vtt = srtToVtt(srt);
    expect(vtt.startsWith('WEBVTT')).toBe(true);
    expect(vtt).toContain('00:00:01.500 --> 00:00:04.250');
    expect(vtt).toContain('Merhaba dünya!');
  });
});
