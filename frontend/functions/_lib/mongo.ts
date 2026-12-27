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
 * Seed starter engineers and community blueprints if the MongoDB users collection is empty.
 * Guarded by an isolate-level flag so hot requests avoid repeated countDocuments calls.
 */
export async function ensureStarterSeed(db: Db, env?: PagesEnv): Promise<void> {
  if (starterSeedReady) return;
  const usersCol = db.collection('users');
  const existing = await usersCol.countDocuments({}, { limit: 1 });
  if (existing > 0) {
    starterSeedReady = true;
    return;
  }

  const now = new Date();
  const seedDemoEnabled = env?.SEED_DEMO_ACCOUNTS === 'true';
  const kaelPasswordHash = seedDemoEnabled
    ? await hashPassword('DoomBot!2026')
    : `disabled_seed$${crypto.randomUUID()}$${crypto.randomUUID()}`;
  const novaPasswordHash = seedDemoEnabled
    ? await hashPassword('DoomBot!2026')
    : `disabled_seed$${crypto.randomUUID()}$${crypto.randomUUID()}`;
  const allComponents = COMPONENT_CATALOG.map((c) => c.id);

  const seedUsers = [
    {
      username: 'kael_robotics',
      email: 'kael@doombot.dev',
      passwordHash: kaelPasswordHash,
      avatarColor: '#A3E635',
      bio: 'Autonomous pathfinding & LiDAR navigation specialist.',
      xp: 3850,
      ...computeLevelFromXp(3850),
      elo: 1180,
      unlockedComponents: allComponents,
      achievements: ['ach_first_robot', 'ach_first_program', 'ach_first_challenge', 'ach_three_challenges', 'ach_published_bot'],
      stats: { totalRobots: 1, challengesCompleted: 6, battleVictories: 9, simulationMinutes: 142, bestEfficiency: 94 },
      createdAt: now,
      updatedAt: now,
    },
    {
      username: 'nova_dynamics',
      email: 'nova@doombot.dev',
      passwordHash: novaPasswordHash,
      avatarColor: '#60A5FA',
      bio: 'High-torque Sumo chassis designer and PID tuner.',
      xp: 2940,
      ...computeLevelFromXp(2940),
      elo: 1240,
      unlockedComponents: allComponents,
      achievements: ['ach_first_robot', 'ach_first_program', 'ach_first_victory', 'ach_published_bot'],
      stats: { totalRobots: 1, challengesCompleted: 5, battleVictories: 14, simulationMinutes: 118, bestEfficiency: 88 },
      createdAt: now,
      updatedAt: now,
    },
  ];

  const userRes = await usersCol.insertMany(seedUsers);
  const kaelId = String(userRes.insertedIds[0]);
  const novaId = String(userRes.insertedIds[1]);

  const valkyrieComps = [
    { instanceId: 'c1', componentId: 'move_turbo_motor', slotId: 'slot_wl', x: -54, y: 12, rotation: 0 },
    { instanceId: 'c2', componentId: 'move_turbo_motor', slotId: 'slot_wr', x: 54, y: 12, rotation: 0 },
    { instanceId: 'c3', componentId: 'sensor_ultrasonic', slotId: 'slot_front', x: 0, y: -72, rotation: 0 },
    { instanceId: 'c4', componentId: 'sensor_camera', slotId: 'slot_top', x: 0, y: -8, rotation: 0 },
  ];
  const titanComps = [
    { instanceId: 'b1', componentId: 'move_tank_tracks', slotId: 'slot_wl', x: -66, y: 4, rotation: 0 },
    { instanceId: 'b2', componentId: 'move_tank_tracks', slotId: 'slot_wr', x: 66, y: 4, rotation: 0 },
    { instanceId: 'b3', componentId: 'add_armor_plate', slotId: 'slot_front', x: 0, y: -74, rotation: 0 },
    { instanceId: 'b4', componentId: 'add_battery_lipo', slotId: 'slot_rear', x: 0, y: 74, rotation: 0 },
  ];

  await db.collection('robots').insertMany([
    {
      ownerId: kaelId,
      ownerUsername: 'kael_robotics',
      name: 'Valkyrie Scout Mk-IV',
      description: 'Agile ultrasonic + LiDAR autonomous explorer built for maze escape.',
      chassisType: 'body_racing',
      components: valkyrieComps,
      appearance: {
        primaryColor: '#1E293B',
        secondaryColor: '#334155',
        ledColor: '#60A5FA',
        eyeStyle: 'tactical',
        skin: 'brushed_titanium',
        accessory: 'spoiler',
        visualEffect: 'thruster_trail',
      },
      stats: calculateRobotStats('body_racing', valkyrieComps),
      program: defaultStarterProgram(),
      isPublished: true,
      likes: 42,
      likedBy: [],
      clonesCount: 15,
      createdAt: now,
      updatedAt: now,
    },
    {
      ownerId: novaId,
      ownerUsername: 'nova_dynamics',
      name: 'Titan Sumo Bruiser',
      description: 'Armored tank-treaded juggernaut engineered for Robot Sumo.',
      chassisType: 'body_heavy',
      components: titanComps,
      appearance: {
        primaryColor: '#27272A',
        secondaryColor: '#7F1D1D',
        ledColor: '#F87171',
        eyeStyle: 'dual_optics',
        skin: 'stealth_alloy',
        accessory: 'roll_cage',
        visualEffect: 'overdrive_glow',
      },
      stats: calculateRobotStats('body_heavy', titanComps),
      program: defaultStarterProgram(),
      isPublished: true,
      likes: 37,
      likedBy: [],
      clonesCount: 11,
      createdAt: now,
      updatedAt: now,
    },
  ]);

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
