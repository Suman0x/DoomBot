import { Db, MongoClient, ObjectId } from 'mongodb';
import {
  ACHIEVEMENTS,
  COMPONENT_CATALOG,
  computeEloDeltas,
  computeLevelFromXp,
  MpRoomState,
  RobotDesign,
} from '@doombot/shared';
import type { Env } from './env';

const DEFAULT_DB_NAME = 'doombot';

function resolveDbNameFromUri(uri: string): string {
  const match = uri.match(/^mongodb(?:\+srv)?:\/\/[^/?#]+\/([^/?#]+)/i);
  if (!match?.[1]) return DEFAULT_DB_NAME;
  try {
    const decoded = decodeURIComponent(match[1]).trim();
    return decoded || DEFAULT_DB_NAME;
  } catch {
    return DEFAULT_DB_NAME;
  }
}

function logMongoError(operation: string, err: unknown): string {
  const message = err instanceof Error ? err.message : String(err);
  console.error(
    JSON.stringify({
      level: 'error',
      scope: 'multiplayer-mongo',
      timestamp: new Date().toISOString(),
      operation,
      name: err instanceof Error ? err.name : undefined,
      message,
    })
  );
  return message;
}

type MongoResult<T> = { ok: true; data: T } | { ok: false; error: string };

async function withMongoDb<T>(env: Env, operation: string, fn: (db: Db) => Promise<T>): Promise<MongoResult<T>> {
  const uri = env.MONGODB_URI?.trim();
  if (!uri) {
    const error = 'MONGODB_URI is not configured';
    logMongoError(operation, error);
    return { ok: false, error };
  }
  const dbName = resolveDbNameFromUri(uri);
  const client = new MongoClient(uri, {
    serverSelectionTimeoutMS: 8000,
    connectTimeoutMS: 8000,
    maxPoolSize: 1,
  });
  try {
    await client.connect();
    const data = await fn(client.db(dbName));
    return { ok: true, data };
  } catch (err) {
    return { ok: false, error: logMongoError(operation, err) };
  } finally {
    await client.close().catch(() => undefined);
  }
}

export async function loadPlayerBlueprint(
  env: Env,
  userId: string,
  robotId: string
): Promise<{ ok: boolean; robot: RobotDesign | null; elo: number; error?: string }> {
  const res = await withMongoDb(env, 'loadPlayerBlueprint', async (db) => {
    const userDoc = ObjectId.isValid(userId)
      ? await db.collection('users').findOne({ _id: new ObjectId(userId) })
      : null;
    const robotDoc = ObjectId.isValid(robotId)
      ? await db.collection('robots').findOne({ _id: new ObjectId(robotId) })
      : null;
    const robot =
      robotDoc && (String(robotDoc.ownerId) === userId || robotDoc.isPublished)
        ? ({ ...robotDoc, id: String(robotDoc._id) } as unknown as RobotDesign)
        : null;
    return {
      robot,
      elo: typeof userDoc?.elo === 'number' ? userDoc.elo : 1000,
    };
  });
  if (!res.ok) {
    return { ok: false, robot: null, elo: 1000, error: res.error };
  }
  return { ok: true, ...res.data };
}

export async function persistMatchOutcome(
  env: Env,
  room: MpRoomState,
  winnerIndex: number
): Promise<{ ok: boolean; rewards: Record<string, number>; eloDeltas: Record<string, number>; error?: string }> {
  const [p1, p2] = room.players;
  const rewards: Record<string, number> = {};
  const eloDeltas: Record<string, number> = {};
  if (!p1 || !p2) return { ok: true, rewards, eloDeltas };

  const res = await withMongoDb(env, 'persistMatchOutcome', async (db) => {
    const usersCol = db.collection('users');
    const activitiesCol = db.collection('activities');
    const battlesCol = db.collection('battles');

    const [u0, u1] = await Promise.all([
      ObjectId.isValid(p1.userId) ? usersCol.findOne({ _id: new ObjectId(p1.userId) }) : null,
      ObjectId.isValid(p2.userId) ? usersCol.findOne({ _id: new ObjectId(p2.userId) }) : null,
    ]);
    const elo0 = typeof u0?.elo === 'number' ? u0.elo : 1000;
    const elo1 = typeof u1?.elo === 'number' ? u1.elo : 1000;
    const [delta0, delta1] = computeEloDeltas(elo0, elo1, winnerIndex);
    eloDeltas[p1.userId] = delta0;
    eloDeltas[p2.userId] = delta1;

    const now = new Date();
    const simMinutesDelta = Math.round(Math.min(10, Math.max(0.3, room.elapsedSec / 60)) * 10) / 10;
    const pairs = [
      { pl: p1, opp: p2, doc: u0, elo: elo0, delta: delta0, idx: 0 },
      { pl: p2, opp: p1, doc: u1, elo: elo1, delta: delta1, idx: 1 },
    ];

    for (const item of pairs) {
      const outcome: 'player' | 'opponent' | 'draw' =
        winnerIndex === -1 ? 'draw' : winnerIndex === item.idx ? 'player' : 'opponent';
      const xpEarned = outcome === 'player' ? 260 : outcome === 'draw' ? 90 : 40;
      rewards[item.pl.userId] = xpEarned;

      await battlesCol.insertOne({
        mode: room.mode,
        playerUserId: item.pl.userId,
        playerUsername: item.pl.username,
        playerRobotId: item.pl.robotId,
        playerRobotName: item.pl.robotName,
        opponentName: item.opp.username,
        isMultiplayer: true,
        roomId: room.roomId,
        winner: outcome,
        playerScore: Math.round(item.pl.score),
        opponentScore: Math.round(item.opp.score),
        playerHealthRemaining: Math.round(item.pl.hp),
        durationSec: Math.round(room.elapsedSec),
        xpEarned,
        logs: room.logs.slice(-100),
        createdAt: now,
        updatedAt: now,
      });

      const pendingActivities: Array<{
        userId: string;
        type: string;
        title: string;
        subtitle: string;
        xp: number;
        createdAt: Date;
        updatedAt: Date;
      }> = [];

      if (outcome === 'player') {
        pendingActivities.push({
          userId: item.pl.userId,
          type: 'battle_won',
          title: `Victory vs ${item.opp.username}`,
          subtitle: `Ranked MP • Mode: ${room.mode.replace(/_/g, ' ')} • Score ${Math.round(item.pl.score)}`,
          xp: xpEarned,
          createdAt: now,
          updatedAt: now,
        });
      }

      if (item.doc && ObjectId.isValid(item.pl.userId)) {
        const oid = new ObjectId(item.pl.userId);
        const incOps: Record<string, number> = {
          xp: xpEarned,
          'stats.simulationMinutes': simMinutesDelta,
        };
        if (outcome === 'player') {
          incOps['stats.battleVictories'] = 1;
        }
        const nextElo = Math.max(100, item.elo + item.delta);
        await usersCol.updateOne(
          { _id: oid },
          {
            $inc: incOps,
            $set: { elo: nextElo, updatedAt: now },
          }
        );

        if (outcome === 'player') {
          const def = ACHIEVEMENTS.find((a) => a.id === 'ach_first_victory');
          if (def) {
            const achClaim = await usersCol.updateOne(
              { _id: oid, achievements: { $ne: def.id } },
              {
                $addToSet: { achievements: def.id },
                $inc: { xp: def.xpBonus },
                $set: { updatedAt: now },
              }
            );
            if (achClaim.modifiedCount === 1) {
              pendingActivities.push({
                userId: item.pl.userId,
                type: 'achievement_unlocked',
                title: `Achievement: ${def.title}`,
                subtitle: def.description,
                xp: def.xpBonus,
                createdAt: now,
                updatedAt: now,
              });
            }
          }
        }

        const latestDoc = await usersCol.findOne({ _id: oid });
        if (latestDoc) {
          const totalXp = typeof latestDoc.xp === 'number' ? latestDoc.xp : 0;
          const levelInfo = computeLevelFromXp(totalXp);
          const currentUnlocked = new Set<string>(
            Array.isArray(latestDoc.unlockedComponents) ? latestDoc.unlockedComponents.map(String) : []
          );
          const missingComponents = COMPONENT_CATALOG.filter(
            (comp) => comp.unlockLevel <= levelInfo.level && !currentUnlocked.has(comp.id)
          ).map((comp) => comp.id);

          const syncUpdate: Record<string, unknown> = {
            $set: { level: levelInfo.level, rank: levelInfo.rank, updatedAt: now },
          };
          if (missingComponents.length > 0) {
            syncUpdate.$addToSet = { unlockedComponents: { $each: missingComponents } };
          }
          await usersCol.updateOne({ _id: oid }, syncUpdate);
        }
      }

      if (pendingActivities.length > 0) {
        await activitiesCol.insertMany(pendingActivities);
      }
    }
  });

  if (!res.ok) {
    return { ok: false, rewards, eloDeltas, error: res.error };
  }
  return { ok: true, rewards, eloDeltas };
}
