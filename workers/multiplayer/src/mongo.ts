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

const DB_NAME = 'doombot';

async function withMongoDb<T>(env: Env, fn: (db: Db) => Promise<T>): Promise<T | null> {
  const uri = env.MONGODB_URI?.trim();
  if (!uri) return null;
  const client = new MongoClient(uri, {
    serverSelectionTimeoutMS: 8000,
    connectTimeoutMS: 8000,
    maxPoolSize: 1,
  });
  try {
    await client.connect();
    return await fn(client.db(DB_NAME));
  } catch (err) {
    console.error(JSON.stringify({ message: 'mongodb error', error: err instanceof Error ? err.message : String(err) }));
    return null;
  } finally {
    await client.close().catch(() => undefined);
  }
}

export async function loadPlayerBlueprint(
  env: Env,
  userId: string,
  robotId: string
): Promise<{ robot: RobotDesign | null; elo: number }> {
  const res = await withMongoDb(env, async (db) => {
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
  return res ?? { robot: null, elo: 1000 };
}

export async function persistMatchOutcome(
  env: Env,
  room: MpRoomState,
  winnerIndex: number
): Promise<{ rewards: Record<string, number>; eloDeltas: Record<string, number> }> {
  const [p1, p2] = room.players;
  const rewards: Record<string, number> = {};
  const eloDeltas: Record<string, number> = {};
  if (!p1 || !p2) return { rewards, eloDeltas };

  await withMongoDb(env, async (db) => {
    const usersCol = db.collection('users');
    const u0 = ObjectId.isValid(p1.userId) ? await usersCol.findOne({ _id: new ObjectId(p1.userId) }) : null;
    const u1 = ObjectId.isValid(p2.userId) ? await usersCol.findOne({ _id: new ObjectId(p2.userId) }) : null;
    const elo0 = typeof u0?.elo === 'number' ? u0.elo : 1000;
    const elo1 = typeof u1?.elo === 'number' ? u1.elo : 1000;
    const [delta0, delta1] = computeEloDeltas(elo0, elo1, winnerIndex);
    eloDeltas[p1.userId] = delta0;
    eloDeltas[p2.userId] = delta1;

    const now = new Date();
    const pairs = [
      { pl: p1, opp: p2, doc: u0, elo: elo0, delta: delta0, idx: 0 },
      { pl: p2, opp: p1, doc: u1, elo: elo1, delta: delta1, idx: 1 },
    ];

    for (const item of pairs) {
      const outcome: 'player' | 'opponent' | 'draw' =
        winnerIndex === -1 ? 'draw' : winnerIndex === item.idx ? 'player' : 'opponent';
      const xpEarned = outcome === 'player' ? 260 : outcome === 'draw' ? 90 : 40;
      rewards[item.pl.userId] = xpEarned;

      await db.collection('battles').insertOne({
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
        logs: room.logs,
        createdAt: now,
        updatedAt: now,
      });

      if (item.doc && ObjectId.isValid(item.pl.userId)) {
        let totalXp = (item.doc.xp ?? 0) + xpEarned;
        const achievements: string[] = Array.isArray(item.doc.achievements) ? [...item.doc.achievements] : [];
        if (outcome === 'player' && !achievements.includes('ach_first_victory')) {
          const def = ACHIEVEMENTS.find((a) => a.id === 'ach_first_victory');
          if (def) {
            achievements.push('ach_first_victory');
            totalXp += def.xpBonus;
          }
        }
        const levelInfo = computeLevelFromXp(totalXp);
        const unlockedSet = new Set<string>(Array.isArray(item.doc.unlockedComponents) ? item.doc.unlockedComponents : []);
        for (const comp of COMPONENT_CATALOG) {
          if (comp.unlockLevel <= levelInfo.level) unlockedSet.add(comp.id);
        }
        const stats = {
          ...(item.doc.stats || { totalRobots: 0, challengesCompleted: 0, battleVictories: 0, simulationMinutes: 0, bestEfficiency: 0 }),
          battleVictories: (item.doc.stats?.battleVictories ?? 0) + (outcome === 'player' ? 1 : 0),
        };
        await usersCol.updateOne(
          { _id: new ObjectId(item.pl.userId) },
          {
            $set: {
              elo: Math.max(100, item.elo + item.delta),
              xp: totalXp,
              level: levelInfo.level,
              rank: levelInfo.rank,
              achievements,
              unlockedComponents: Array.from(unlockedSet),
              stats,
              updatedAt: now,
            },
          }
        );
      }
    }
  });

  return { rewards, eloDeltas };
}
