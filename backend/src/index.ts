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
    .filter(Boolean);
}

export async function createAppServer() {
  await connectDatabase();
  await seedMongoCatalogIfConnected();

  const allowedOrigins = parseAllowedOrigins(env.CLIENT_URL);
  const allowPagesPreviews = allowedOrigins.some((o) => o.endsWith('.pages.dev'));
  const corsOrigin = (origin: string | undefined, cb: (err: Error | null, allow?: boolean) => void) => {
    if (!origin || allowedOrigins.includes('*') || allowedOrigins.includes(origin.replace(/\/+$/, ''))) {
      cb(null, true);
      return;
    }
    if (allowPagesPreviews && /^https:\/\/[a-z0-9-]+\.[a-z0-9-]+\.pages\.dev$/i.test(origin)) {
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
  app.use(express.json({ limit: '2mb' }));

  app.use('/api', apiRouter);
  app.use(errorHandler);

  const server = http.createServer(app);
  const io = new SocketServer(server, {
    cors: {
      origin: corsOrigin,
      methods: ['GET', 'POST'],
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
