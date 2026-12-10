import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import useragent from 'express-useragent';
import type { Request } from 'express';
import type { BrowserInfo } from '../../shared/types.js';

export function createSecurityHeaders(isProd: boolean) {
  return helmet({
    contentSecurityPolicy: isProd
      ? {
          directives: {
            defaultSrc: ["'self'"],
            scriptSrc: [
              "'self'",
              "'unsafe-inline'",
              'https://www.youtube.com',
              'https://s.ytimg.com',
              'https://player.vimeo.com',
              'https://geo.dailymotion.com',
              'https://player.twitch.tv'
            ],
            styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
            fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
            imgSrc: ["'self'", 'data:', 'blob:', 'https:', 'http:'],
            mediaSrc: ["'self'", 'blob:', 'data:', 'https:', 'http:'],
            frameSrc: [
              "'self'",
              'https://www.youtube.com',
              'https://www.youtube-nocookie.com',
              'https://player.vimeo.com',
              'https://geo.dailymotion.com',
              'https://www.dailymotion.com',
              'https://player.twitch.tv',
              'https://player.kick.com',
              'https:'
            ],
            connectSrc: ["'self'", 'ws:', 'wss:', 'https:', 'http:'],
            workerSrc: ["'self'", 'blob:']
          }
        }
      : false,
    crossOriginEmbedderPolicy: false
  });
}

export const apiRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 90,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests. Please slow down.' }
});

export const mediaResolveLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many media resolve requests. Please wait a moment.' }
});

export function extractBrowserInfoFromRequest(req: Request): BrowserInfo {
  const uaHeader = req.headers['user-agent'] || '';
  const parsed = useragent.parse(uaHeader);
  return {
    browser: parsed.browser || 'Unknown',
    version: parsed.version || '',
    os: parsed.os || 'Unknown',
    platform: parsed.platform || 'Unknown',
    isMobile: Boolean(parsed.isMobile)
  };
}

export function extractBrowserInfoFromHeader(uaHeader?: string): BrowserInfo {
  const parsed = useragent.parse(uaHeader || '');
  return {
    browser: parsed.browser || 'Unknown',
    version: parsed.version || '',
    os: parsed.os || 'Unknown',
    platform: parsed.platform || 'Unknown',
    isMobile: Boolean(parsed.isMobile)
  };
}
