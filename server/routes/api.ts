import { Router } from 'express';
import { z } from 'zod';
import { config } from '../config.js';
import { apiRateLimiter, extractBrowserInfoFromRequest, mediaResolveLimiter } from '../middleware/security.js';
import { resolveMediaUrl, searchYouTube } from '../services/mediaResolver.js';
import type { RoomManager } from '../services/roomManager.js';

const createRoomSchema = z.object({
  name: z.string().max(60).optional(),
  password: z.string().max(64).optional(),
  controlMode: z.enum(['everyone', 'host-only']).optional(),
  hostToken: z.string().max(80).optional()
});

const resolveMediaSchema = z.object({
  url: z.string().min(4).max(2048)
});

export function createApiRouter(roomManager: RoomManager): Router {
  const router = Router();

  router.get('/health', (_req, res) => {
    res.json({
      status: 'ok',
      version: '2.0.0',
      activeRooms: roomManager.getActiveRoomCount(),
      serverTime: Date.now(),
      uptimeSec: Math.floor(process.uptime())
    });
  });

  router.get('/client-info', (req, res) => {
    res.json({
      browserInfo: extractBrowserInfoFromRequest(req),
      serverTime: Date.now()
    });
  });

  router.get('/webrtc-config', (_req, res) => {
    res.json({
      iceServers: config.iceServers
    });
  });

  router.post('/rooms', apiRateLimiter, (req, res) => {
    const parsed = createRoomSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid room options' });
      return;
    }
    const created = roomManager.createRoom(parsed.data);
    res.status(201).json(created);
  });

  router.get('/rooms/:id/check', apiRateLimiter, (req, res) => {
    const roomId = String(req.params.id || '');
    const status = roomManager.checkRoom(roomId);
    res.json(status);
  });

  router.post('/media/resolve', mediaResolveLimiter, async (req, res) => {
    const parsed = resolveMediaSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: 'INVALID_URL' });
      return;
    }
    try {
      const resolved = await resolveMediaUrl(parsed.data.url);
      res.json(resolved);
    } catch (err) {
      const code = err instanceof Error ? err.message : 'RESOLVE_FAILED';
      const status = code === 'PRIVATE_HOST_BLOCKED' || code === 'UNSUPPORTED_PROTOCOL' ? 403 : 422;
      res.status(status).json({ error: code });
    }
  });

  router.get('/media/search', mediaResolveLimiter, async (req, res) => {
    const q = String(req.query.q || '').trim();
    if (q.length < 2 || q.length > 120) {
      res.status(400).json({ error: 'INVALID_QUERY', results: [] });
      return;
    }
    try {
      const results = await searchYouTube(q, 10);
      res.json({ results });
    } catch {
      res.json({ results: [] });
    }
  });

  return router;
}
