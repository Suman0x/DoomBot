import http from 'http';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { Server as SocketServer } from 'socket.io';
import { env } from './config/env';
import { connectDatabase } from './config/db';
import { seedMongoCatalogIfConnected } from './services/dataStore';
import apiRouter from './routes';
import { errorHandler } from './middleware/errorHandler';
import { initBattleSockets } from './sockets/battleSocket';

function parseAllowedOrigins(raw: string): string[] {
  return raw
    .split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter((o) => Boolean(o) && o !== '*');
}

function isDoomBotPagesOrigin(origin: string): boolean {
  return /^https:\/\/[a-z0-9-]+\.doombot\.pages\.dev$/i.test(origin);
}

function isLocalDevOrigin(origin: string): boolean {
  return /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin);
}

export async function createAppServer() {
  await connectDatabase();
  await seedMongoCatalogIfConnected();

  const allowedOrigins = parseAllowedOrigins(env.CLIENT_URL);
  const allowDoomBotPreviews = allowedOrigins.some(
    (o) => o === 'https://doombot.pages.dev' || o.endsWith('.doombot.pages.dev')
  );
  const corsOrigin = (origin: string | undefined, cb: (err: Error | null, allow?: boolean) => void) => {
    if (!origin) {
      cb(null, true);
      return;
    }
    const normalized = origin.replace(/\/+$/, '');
    if (allowedOrigins.includes(normalized)) {
      cb(null, true);
      return;
    }
    if (allowDoomBotPreviews && isDoomBotPagesOrigin(normalized)) {
      cb(null, true);
      return;
    }
    if (env.NODE_ENV !== 'production' && isLocalDevOrigin(normalized)) {
      cb(null, true);
      return;
    }
    cb(new Error('Not allowed by CORS'));
  };

  const app = express();
  app.set('trust proxy', 1);
  app.use(helmet({ crossOriginResourcePolicy: false }));
  app.use(
    cors({
      origin: corsOrigin,
      credentials: true,
    })
  );
  app.use(
    express.json({
      limit: '2mb',
      verify: (req, _res, buf) => {
        if ((req as express.Request).originalUrl?.includes('/api/billing/webhook')) {
          (req as express.Request & { rawBody?: string }).rawBody = buf.toString('utf8');
        }
      },
    })
  );

  app.use('/api', apiRouter);
  app.use(errorHandler);

  const server = http.createServer(app);
  const io = new SocketServer(server, {
    cors: {
      origin: corsOrigin,
      methods: ['GET', 'POST'],
      credentials: true,
    },
  });

  initBattleSockets(io);

  return { app, server, io };
}

if (require.main === module) {
  createAppServer().then(({ server }) => {
    server.listen(env.PORT, () => {
      console.log(`[DoomBot API] Listening on http://localhost:${env.PORT}`);
    });
  });
}
