import { Db, MongoClient, ObjectId } from 'mongodb';
import {
  ACHIEVEMENTS,
  calculateRobotStats,
  CHALLENGES,
  COMPONENT_CATALOG,
  computeLevelFromXp,
  RobotDesign,
  UserProfile,
} from '@doombot/shared';
import { hashPassword } from './crypto';
import type { PagesEnv } from './types';

export interface StoredUser extends UserProfile {
  passwordHash: string;
}

const DEFAULT_DB_NAME = 'doombot';
let indexesReady = false;
let starterSeedReady = false;
let initPromise: Promise<void> | null = null;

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

async function ensureUserIndexes(db: Db): Promise<void> {
  if (indexesReady) return;
  if (!initPromise) {
    initPromise = (async () => {
      const usersCol = db.collection('users');
      await Promise.all([
        usersCol.createIndex({ email: 1 }, { unique: true, name: 'uniq_users_email' }),
        usersCol.createIndex(
          { username: 1 },
          { unique: true, name: 'uniq_users_username', collation: { locale: 'en', strength: 2 } }
        ),
        db.collection('ai_usage').createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0, name: 'ttl_ai_usage' }),
      ]);
      indexesReady = true;
    })().catch((err) => {
      console.error(
        JSON.stringify({
          level: 'error',
          scope: 'pages-mongo-indexes',
          timestamp: new Date().toISOString(),
          message: err instanceof Error ? err.message : String(err),
        })
      );
      initPromise = null;
    });
  }
  await initPromise;
}

/**
 * Connect to MongoDB Atlas for a single Worker/Pages invocation and ensure the client closes cleanly.
 */
export async function withMongoDb<T>(env: PagesEnv, fn: (db: Db) => Promise<T>): Promise<T> {
  const uri = env.MONGODB_URI?.trim();
  if (!uri) {
    throw new Error('MONGODB_URI is not configured in Cloudflare Pages environment variables.');
  }
  const dbName = resolveDbNameFromUri(uri);
  const client = new MongoClient(uri, {
    serverSelectionTimeoutMS: 8000,
    connectTimeoutMS: 8000,
    maxPoolSize: 1,
  });
  try {
    await client.connect();
    const db = client.db(dbName);
    await ensureUserIndexes(db);
    return await fn(db);
  } finally {
    await client.close().catch(() => undefined);
  }
}

export function toObjectId(id: string): ObjectId | null {
  return ObjectId.isValid(id) ? new ObjectId(id) : null;
}

export function sanitizeUser(u: StoredUser): UserProfile {
  const { passwordHash: _ignored, ...profile } = u;
  return { ...profile, elo: profile.elo ?? 1000 };
}

export function mapMongoUser(doc: Record<string, any>): StoredUser {
  return {
    id: String(doc._id),
    username: doc.username,
    email: doc.email,
    passwordHash: doc.passwordHash,
    avatarColor: doc.avatarColor || '#A3E635',
    avatarIcon: doc.avatarIcon || 'initials',
    featuredRobotId: doc.featuredRobotId || '',
    bio: doc.bio || 'Robotics engineer building autonomous machines.',
    xp: doc.xp ?? 0,
    level: doc.level ?? 1,
    rank: doc.rank || 'Rookie Engineer',
    elo: doc.elo ?? 1000,
    unlockedComponents: doc.unlockedComponents || [],
    achievements: doc.achievements || [],
    stats: doc.stats || {
      totalRobots: 0,
      challengesCompleted: 0,
      battleVictories: 0,
      simulationMinutes: 0,
      bestEfficiency: 0,
    },
    storyProgress: doc.storyProgress || undefined,
    createdAt: doc.createdAt ? new Date(doc.createdAt).toISOString() : new Date().toISOString(),
  };
}

export function mapMongoRobot(doc: Record<string, any>): RobotDesign {
  const { _id, ...rest } = doc;
  return {
    ...rest,
    id: String(_id),
    createdAt: doc.createdAt ? new Date(doc.createdAt).toISOString() : new Date().toISOString(),
    updatedAt: doc.updatedAt ? new Date(doc.updatedAt).toISOString() : new Date().toISOString(),
  } as RobotDesign;
}

function defaultStarterProgram() {
  return {
    workspaceJson: {
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: 'doombot_when_start',
            id: 'blk_start',
            x: 32,
            y: 32,
            next: {
              block: {
                type: 'doombot_forever',
                id: 'blk_forever',
                inputs: {
                  DO: {
                    block: {
                      type: 'doombot_if_else',
                      id: 'blk_if',
                      inputs: {
                        COND: { block: { type: 'doombot_obstacle_detected', id: 'blk_obs' } },
                        THEN: {
                          block: {
                            type: 'doombot_turn_right',
                            id: 'blk_turn',
                            fields: { ANGLE: 60 },
                            next: {
                              block: { type: 'doombot_wait', id: 'blk_wait', fields: { SECONDS: 0.35 } },
                            },
                          },
                        },
                        ELSE: {
                          block: { type: 'doombot_move_forward', id: 'blk_fwd', fields: { SPEED: 80 } },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        ],
      },
    },
    compiled: {
      version: 1,
      onStart: [
        {
          id: 'inst_loop_1',
          type: 'FOREVER' as const,
          body: [
            {
              id: 'inst_if_1',
              type: 'IF' as const,
              condition: { kind: 'OBSTACLE_DETECTED' as const },
              thenBranch: [
                { id: 'inst_turn_1', type: 'TURN_RIGHT' as const, angle: 60 },
                { id: 'inst_wait_1', type: 'WAIT' as const, seconds: 0.35 },
              ],
              elseBranch: [{ id: 'inst_fwd_1', type: 'MOVE_FORWARD' as const, speed: 80 }],
            },
          ],
        },
      ],
      onObstacle: [],
      onLowBattery: [{ id: 'inst_slow_1', type: 'SET_MOTOR_SPEED' as const, speed: 45 }],
      variables: [],
      blockCount: 6,
    },
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Seed static catalog collections (components, challenges, achievements) when empty.
 * Fake/demo user profiles are intentionally NOT seeded so leaderboards only show real players.
 */
export async function ensureStarterSeed(db: Db, _env?: PagesEnv): Promise<void> {
  if (starterSeedReady) return;

  await Promise.all([
    db.collection('components').countDocuments({}, { limit: 1 }).then((n) =>
      n === 0 ? db.collection('components').insertMany(COMPONENT_CATALOG.map((c) => ({ ...c }))) : undefined
    ),
    db.collection('challenges').countDocuments({}, { limit: 1 }).then((n) =>
      n === 0
        ? db.collection('challenges').insertMany(
            CHALLENGES.map((ch) => ({
              id: ch.id,
              slug: ch.slug,
              order: ch.order,
              title: ch.title,
              difficulty: ch.difficulty,
              xpReward: ch.xpReward,
              config: ch,
            }))
          )
        : undefined
    ),
    db.collection('achievements').countDocuments({}, { limit: 1 }).then((n) =>
      n === 0 ? db.collection('achievements').insertMany(ACHIEVEMENTS.map((a) => ({ ...a }))) : undefined
    ),
  ]);
  starterSeedReady = true;
}
