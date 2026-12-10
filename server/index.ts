import express from 'express';
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import cors from 'cors';
import { Server as SocketIOServer } from 'socket.io';
import type { ClientToServerEvents, ServerToClientEvents } from '../shared/events.js';
import { config } from './config.js';
import { FenoDatabase } from './db/database.js';
import { createSecurityHeaders } from './middleware/security.js';
import { createApiRouter } from './routes/api.js';
import { RoomManager } from './services/roomManager.js';
import { registerSocketHandlers } from './socket/handlers.js';

export interface AppInstance {
  app: express.Express;
  server: http.Server;
  io: SocketIOServer<ClientToServerEvents, ServerToClientEvents>;
  db: FenoDatabase;
  roomManager: RoomManager;
  close: () => Promise<void>;
}

export function createApp(options?: { databasePath?: string; isProd?: boolean }): AppInstance {
  const isProd = options?.isProd ?? config.isProd;
  const dbPath = options?.databasePath ?? config.databasePath;

  const app = express();
  app.set('trust proxy', 1);

  const server = http.createServer(app);
  const io = new SocketIOServer<ClientToServerEvents, ServerToClientEvents>(server, {
    cors: {
      origin: config.corsOrigin === '*' ? true : config.corsOrigin.split(',').map((s) => s.trim()),
      methods: ['GET', 'POST']
    },
    pingInterval: 15000,
    pingTimeout: 10000
  });

  const db = new FenoDatabase(dbPath);
  const roomManager = new RoomManager(db);

  // Prune very old idle rooms on startup
  db.pruneStaleRooms(config.roomRetentionDays * 24 * 60 * 60 * 1000);

  app.use(createSecurityHeaders(isProd));
  app.use(
    cors({
      origin: config.corsOrigin === '*' ? true : config.corsOrigin.split(',').map((s) => s.trim())
    })
  );
  app.use(express.json({ limit: '512kb' }));
  app.use(express.urlencoded({ extended: true, limit: '512kb' }));

  // REST API
  app.use('/api', createApiRouter(roomManager));

  // Socket.IO realtime engine
  registerSocketHandlers(io, roomManager);

  // Serve built React SPA when present (dist/client)
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const candidateClientDirs = [
    path.resolve(process.cwd(), 'dist/client'),
    path.resolve(__dirname, '../../client'),
    path.resolve(__dirname, '../../../dist/client')
  ];
  const clientDistDir = candidateClientDirs.find((dir) => fs.existsSync(path.join(dir, 'index.html')));

  if (clientDistDir) {
    app.use(express.static(clientDistDir, { maxAge: isProd ? '7d' : 0 }));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/') || req.path.startsWith('/socket.io/')) {
        next();
        return;
      }
      res.sendFile(path.join(clientDistDir, 'index.html'));
    });
  }

  const close = async () => {
    roomManager.dispose();
    await new Promise<void>((resolve) => io.close(() => resolve()));
    await new Promise<void>((resolve) => server.close(() => resolve()));
    db.close();
  };

  return { app, server, io, db, roomManager, close };
}

// Direct CLI execution guard (skip when imported by tests)
const isMainModule =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isMainModule) {
  const instance = createApp();
  instance.server.listen(config.port, config.host, () => {
    console.log(`[FenoW2G] Server listening on http://${config.host}:${config.port} (${config.nodeEnv})`);
  });

  const shutdown = async (signal: string) => {
    console.log(`\n[FenoW2G] Received ${signal}, shutting down gracefully...`);
    await instance.close();
    process.exit(0);
  };
  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}
