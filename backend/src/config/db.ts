import mongoose from 'mongoose';
import { env } from './env';

let isMongoConnected = false;

function extractDbNameFromUri(uri: string): string | null {
  try {
    // Strip scheme and authority (works for both mongodb:// and mongodb+srv://)
    const afterScheme = uri.replace(/^mongodb(?:\+srv)?:\/\//i, '');
    const slashIdx = afterScheme.indexOf('/');
    if (slashIdx === -1) return null;
    const afterSlash = afterScheme.slice(slashIdx + 1);
    const qIdx = afterSlash.indexOf('?');
    const dbName = (qIdx === -1 ? afterSlash : afterSlash.slice(0, qIdx)).trim();
    return dbName ? decodeURIComponent(dbName) : null;
  } catch {
    return null;
  }
}

export async function connectDatabase(): Promise<boolean> {
  if (!env.MONGODB_URI) {
    if (env.NODE_ENV === 'production') {
      console.error('[DB] WARNING: No MONGODB_URI configured in production. Using local JSON store (ephemeral on serverless/container hosts).');
    } else {
      console.log('[DB] No MONGODB_URI configured. Running with persistent local JSON store (backend/data/db.json).');
    }
    isMongoConnected = false;
    return false;
  }

  const uriDbName = extractDbNameFromUri(env.MONGODB_URI);
  const options: mongoose.ConnectOptions = {
    serverSelectionTimeoutMS: 10000,
    ...(uriDbName ? {} : { dbName: 'doombot' }),
  };

  try {
    await mongoose.connect(env.MONGODB_URI, options);
    isMongoConnected = true;
    const activeDb = mongoose.connection.name || uriDbName || 'doombot';
    console.log(`[DB] Connected to MongoDB via Mongoose (db: ${activeDb}).`);
    return true;
  } catch (err) {
    isMongoConnected = false;
    if (env.NODE_ENV === 'production') {
      console.error('[DB] FATAL: Failed to connect to MongoDB in production:', (err as Error).message);
      throw err;
    }
    console.warn('[DB] MongoDB unavailable; falling back to persistent local JSON store:', (err as Error).message);
    return false;
  }
}

export function getMongoStatus(): boolean {
  return isMongoConnected && mongoose.connection.readyState === 1;
}
