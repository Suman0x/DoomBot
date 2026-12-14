import mongoose from 'mongoose';
import { env } from './env';

let isMongoConnected = false;

export async function connectDatabase(): Promise<boolean> {
  if (!env.MONGODB_URI) {
    console.log('[DB] No MONGODB_URI configured. Running with persistent local JSON store (backend/data/db.json).');
    isMongoConnected = false;
    return false;
  }

  try {
    await mongoose.connect(env.MONGODB_URI, {
      dbName: 'doombot',
      serverSelectionTimeoutMS: 10000,
    });
    isMongoConnected = true;
    console.log('[DB] Connected to MongoDB via Mongoose (db: doombot).');
    return true;
  } catch (err) {
    console.warn('[DB] MongoDB unavailable; falling back to persistent local JSON store:', (err as Error).message);
    isMongoConnected = false;
    return false;
  }
}

export function getMongoStatus(): boolean {
  return isMongoConnected && mongoose.connection.readyState === 1;
}
