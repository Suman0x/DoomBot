import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import {
  ActivityItem,
  BattleRecord,
  ChallengeResultRecord,
  CompiledRobotProgram,
  COMPONENT_CATALOG,
  CHALLENGES,
  ACHIEVEMENTS,
  calculateRobotStats,
  computeLevelFromXp,
  RobotDesign,
  UserProfile,
} from '@doombot/shared';
import { getMongoStatus } from '../config/db';
import { env } from '../config/env';
import { UserModel } from '../models/User';
import { RobotModel } from '../models/Robot';
import {
  AchievementModel,
  ActivityModel,
  BattleModel,
  ChallengeModel,
  ChallengeResultModel,
  ComponentModel,
} from '../models/DomainModels';

export interface StoredUser extends UserProfile {
  passwordHash: string;
  googleId?: string;
}

export interface StoredRobot extends RobotDesign {
  compileXpAwarded?: boolean;
}

interface LocalDbSchema {
  users: StoredUser[];
  robots: StoredRobot[];
  challengeResults: ChallengeResultRecord[];
  battles: BattleRecord[];
  activities: Record<string, ActivityItem[]>;
}

const DATA_FILE_RAW = process.env.DOOMBOT_DATA_PATH || process.env.DOOMBOT_DATA_FILE;
const DATA_FILE = DATA_FILE_RAW
  ? path.resolve(DATA_FILE_RAW)
  : path.resolve(__dirname, '../../data/db.json');
const DATA_DIR = path.dirname(DATA_FILE);

function genId(): string {
  return crypto.randomBytes(12).toString('hex');
}

function defaultStarterProgram(): { workspaceJson: Record<string, unknown>; compiled: CompiledRobotProgram; updatedAt: string } {
  const compiled: CompiledRobotProgram = {
    version: 1,
    onStart: [
      {
        id: 'inst_loop_1',
        type: 'FOREVER',
        body: [
          {
            id: 'inst_if_1',
            type: 'IF',
            condition: { kind: 'OBSTACLE_DETECTED' },
            thenBranch: [
              { id: 'inst_turn_1', type: 'TURN_RIGHT', angle: 60 },
              { id: 'inst_wait_1', type: 'WAIT', seconds: 0.35 },
            ],
            elseBranch: [{ id: 'inst_fwd_1', type: 'MOVE_FORWARD', speed: 80 }],
          },
        ],
      },
    ],
    onObstacle: [],
    onLowBattery: [{ id: 'inst_slow_1', type: 'SET_MOTOR_SPEED', speed: 45 }],
    variables: [],
    blockCount: 6,
  };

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
                              block: {
                                type: 'doombot_wait',
                                id: 'blk_wait',
                                fields: { SECONDS: 0.35 },
                              },
                            },
                          },
                        },
                        ELSE: {
                          block: {
                            type: 'doombot_move_forward',
                            id: 'blk_fwd',
                            fields: { SPEED: 80 },
                          },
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
    compiled,
    updatedAt: new Date().toISOString(),
  };
}

function buildSeedData(): LocalDbSchema {
  const now = new Date().toISOString();
  const hash = env.seedDemoAccounts
    ? bcrypt.hashSync('DoomBot!2026', 10)
    : `disabled$${crypto.randomBytes(32).toString('hex')}`;

  const users: StoredUser[] = [
    {
      id: 'seed_user_kael',
      username: 'kael_robotics',
      email: 'kael@doombot.dev',
      passwordHash: hash,
      avatarColor: '#A3E635',
      bio: 'Autonomous pathfinding & LiDAR navigation specialist.',
      xp: 3850,
      ...computeLevelFromXp(3850),
      unlockedComponents: COMPONENT_CATALOG.map((c) => c.id),
      achievements: ['ach_first_robot', 'ach_first_program', 'ach_first_challenge', 'ach_three_challenges', 'ach_published_bot'],
      stats: { totalRobots: 2, challengesCompleted: 6, battleVictories: 9, simulationMinutes: 142, bestEfficiency: 94 },
      createdAt: now,
    },
    {
      id: 'seed_user_nova',
      username: 'nova_dynamics',
      email: 'nova@doombot.dev',
      passwordHash: hash,
      avatarColor: '#60A5FA',
      bio: 'High-torque Sumo chassis designer and PID tuner.',
      xp: 2940,
      ...computeLevelFromXp(2940),
      unlockedComponents: COMPONENT_CATALOG.map((c) => c.id),
      achievements: ['ach_first_robot', 'ach_first_program', 'ach_first_victory', 'ach_published_bot'],
      stats: { totalRobots: 2, challengesCompleted: 5, battleVictories: 14, simulationMinutes: 118, bestEfficiency: 88 },
      createdAt: now,
    },
    {
      id: 'seed_user_soren',
      username: 'soren_ctrl',
      email: 'soren@doombot.dev',
      passwordHash: hash,
      avatarColor: '#FBBF24',
      bio: 'Minimalist carbon-frame efficiency engineer.',
      xp: 1750,
      ...computeLevelFromXp(1750),
      unlockedComponents: COMPONENT_CATALOG.map((c) => c.id),
      achievements: ['ach_first_robot', 'ach_efficiency_master', 'ach_published_bot'],
      stats: { totalRobots: 1, challengesCompleted: 4, battleVictories: 3, simulationMinutes: 74, bestEfficiency: 96 },
      createdAt: now,
    },
  ];

  const makeSeedRobot = (
    id: string,
    owner: StoredUser,
    name: string,
    description: string,
    chassisType: string,
    components: RobotDesign['components'],
    appearance: RobotDesign['appearance'],
    likes: number,
    clonesCount: number
  ): RobotDesign => ({
    id,
    ownerId: owner.id,
    ownerUsername: owner.username,
    name,
    description,
    chassisType,
    components,
    appearance,
    stats: calculateRobotStats(chassisType, components),
    program: defaultStarterProgram(),
    isPublished: true,
    likes,
    likedBy: [],
    clonesCount,
    createdAt: now,
    updatedAt: now,
  });

  const robots: RobotDesign[] = [
    makeSeedRobot(
      'seed_bot_valkyrie',
      users[0],
      'Valkyrie Scout Mk-IV',
      'Agile ultrasonic + LiDAR autonomous explorer built for maze escape and obstacle runs.',
      'body_racing',
      [
        { instanceId: 'c1', componentId: 'move_turbo_motor', slotId: 'slot_wl', x: -54, y: 12, rotation: 0 },
        { instanceId: 'c2', componentId: 'move_turbo_motor', slotId: 'slot_wr', x: 54, y: 12, rotation: 0 },
        { instanceId: 'c3', componentId: 'sensor_ultrasonic', slotId: 'slot_front', x: 0, y: -72, rotation: 0 },
        { instanceId: 'c4', componentId: 'sensor_camera', slotId: 'slot_top', x: 0, y: -8, rotation: 0 },
        { instanceId: 'c5', componentId: 'add_gyro_fin', slotId: 'slot_rear', x: 0, y: 66, rotation: 0 },
      ],
      {
        primaryColor: '#1E293B',
        secondaryColor: '#334155',
        ledColor: '#60A5FA',
        eyeStyle: 'tactical',
        skin: 'brushed_titanium',
        accessory: 'spoiler',
        visualEffect: 'thruster_trail',
      },
      42,
      15
    ),
    makeSeedRobot(
      'seed_bot_battering',
      users[1],
      'Titan Sumo Bruiser',
      'Armored tank-treaded juggernaut engineered for Robot Sumo and Last Standing.',
      'body_heavy',
      [
        { instanceId: 'b1', componentId: 'move_tank_tracks', slotId: 'slot_wl', x: -66, y: 4, rotation: 0 },
        { instanceId: 'b2', componentId: 'move_tank_tracks', slotId: 'slot_wr', x: 66, y: 4, rotation: 0 },
        { instanceId: 'b3', componentId: 'add_armor_plate', slotId: 'slot_front', x: 0, y: -74, rotation: 0 },
        { instanceId: 'b4', componentId: 'sensor_touch', slotId: 'slot_front', x: 0, y: -62, rotation: 0 },
        { instanceId: 'b5', componentId: 'add_battery_lipo', slotId: 'slot_rear', x: 0, y: 74, rotation: 0 },
      ],
      {
        primaryColor: '#27272A',
        secondaryColor: '#7F1D1D',
        ledColor: '#F87171',
        eyeStyle: 'dual_optics',
        skin: 'stealth_alloy',
        accessory: 'roll_cage',
        visualEffect: 'overdrive_glow',
      },
      37,
      11
    ),
    makeSeedRobot(
      'seed_bot_ion',
      users[2],
      'Ion Feather Eco',
      'Ultra-lightweight endurance chassis tuned for 95%+ Battery Efficiency runs.',
      'body_lightweight',
      [
        { instanceId: 'i1', componentId: 'move_standard_wheel', slotId: 'slot_wl', x: -48, y: 6, rotation: 0 },
        { instanceId: 'i2', componentId: 'move_standard_wheel', slotId: 'slot_wr', x: 48, y: 6, rotation: 0 },
        { instanceId: 'i3', componentId: 'sensor_infrared', slotId: 'slot_front', x: 0, y: -58, rotation: 0 },
        { instanceId: 'i4', componentId: 'add_battery_lipo', slotId: 'slot_rear', x: 0, y: 56, rotation: 0 },
        { instanceId: 'i5', componentId: 'add_led_bar', slotId: 'slot_top', x: 0, y: -10, rotation: 0 },
      ],
      {
        primaryColor: '#18181B',
        secondaryColor: '#3F3F46',
        ledColor: '#A3E635',
        eyeStyle: 'visor',
        skin: 'matte_carbon',
        accessory: 'antenna',
        visualEffect: 'scan_pulse',
      },
      29,
      9
    ),
  ];

  const challengeResults: ChallengeResultRecord[] = [
    {
      id: genId(),
      userId: users[0].id,
      username: users[0].username,
      robotId: robots[0].id,
      robotName: robots[0].name,
      challengeId: 'challenge_speed_challenge',
      completed: true,
      timeSec: 8.4,
      distancePx: 790,
      collisions: 0,
      batteryUsedPct: 18,
      efficiencyScore: 94,
      xpEarned: 380,
      suggestions: ['Optimal velocity curve achieved.'],
      createdAt: now,
    },
    {
      id: genId(),
      userId: users[2].id,
      username: users[2].username,
      robotId: robots[2].id,
      robotName: robots[2].name,
      challengeId: 'challenge_battery_efficiency',
      completed: true,
      timeSec: 16.2,
      distancePx: 760,
      collisions: 0,
      batteryUsedPct: 9,
      efficiencyScore: 96,
      xpEarned: 320,
      suggestions: ['Industry-leading battery conservation.'],
      createdAt: now,
    },
  ];

  const battles: BattleRecord[] = [
    {
      id: genId(),
      mode: 'sumo',
      playerUserId: users[1].id,
      playerUsername: users[1].username,
      playerRobotId: robots[1].id,
      playerRobotName: robots[1].name,
      opponentName: 'Ironclad AI',
      isMultiplayer: false,
      winner: 'player',
      playerScore: 420,
      opponentScore: 180,
      playerHealthRemaining: 76,
      durationSec: 24,
      xpEarned: 220,
      logs: ['Titan Sumo Bruiser pushed Ironclad AI out of the ring.'],
      createdAt: now,
    },
  ];

  return { users, robots, challengeResults, battles, activities: {} };
}

class LocalJsonStore {
  private data: LocalDbSchema;
  private saveTimer: NodeJS.Timeout | null = null;
  private writing = false;
  private pendingWrite = false;

  constructor() {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (fs.existsSync(DATA_FILE)) {
      try {
        const raw = fs.readFileSync(DATA_FILE, 'utf-8');
        this.data = JSON.parse(raw) as LocalDbSchema;
      } catch {
        this.data = buildSeedData();
        this.saveSync();
      }
    } else {
      this.data = buildSeedData();
      this.saveSync();
    }
  }

  private saveSync() {
    const tmpFile = `${DATA_FILE}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(this.data), 'utf-8');
    fs.renameSync(tmpFile, DATA_FILE);
  }

  private async flushAsync() {
    if (this.writing) {
      this.pendingWrite = true;
      return;
    }
    this.writing = true;
    const tmpFile = `${DATA_FILE}.tmp`;
    try {
      await fs.promises.writeFile(tmpFile, JSON.stringify(this.data), 'utf-8');
      await fs.promises.rename(tmpFile, DATA_FILE);
    } catch (err) {
      console.error('[DB] Failed to persist local JSON store:', (err as Error).message);
      await fs.promises.unlink(tmpFile).catch(() => {});
    } finally {
      this.writing = false;
      if (this.pendingWrite) {
        this.pendingWrite = false;
        void this.flushAsync();
      }
    }
  }

  getAll() {
    return this.data;
  }

  commit() {
    if (process.env.NODE_ENV === 'test') {
      this.saveSync();
      return;
    }
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null;
      void this.flushAsync();
    }, 150);
  }
}

const localStore = new LocalJsonStore();

export async function seedMongoCatalogIfConnected() {
  if (!getMongoStatus()) return;
  try {
    await Promise.all([
      ComponentModel.bulkWrite(
        COMPONENT_CATALOG.map((comp) => ({
          updateOne: { filter: { id: comp.id }, update: { $set: comp }, upsert: true },
        }))
      ),
      ChallengeModel.bulkWrite(
        CHALLENGES.map((ch) => ({
          updateOne: {
            filter: { id: ch.id },
            update: {
              $set: { id: ch.id, slug: ch.slug, order: ch.order, title: ch.title, difficulty: ch.difficulty, xpReward: ch.xpReward, config: ch },
            },
            upsert: true,
          },
        }))
      ),
      AchievementModel.bulkWrite(
        ACHIEVEMENTS.map((ach) => ({
          updateOne: { filter: { id: ach.id }, update: { $set: ach }, upsert: true },
        }))
      ),
    ]);

    // Seed initial showcase users, community robots & records if MongoDB database is fresh
    const existingUsers = await UserModel.countDocuments();
    if (existingUsers === 0) {
      const seed = buildSeedData();
      const idMap = new Map<string, string>();
      const robotIdMap = new Map<string, string>();

      for (const u of seed.users) {
        const doc = await UserModel.create({
          username: u.username,
          email: u.email.toLowerCase(),
          passwordHash: u.passwordHash,
          avatarColor: u.avatarColor,
          bio: u.bio,
          xp: u.xp,
          level: u.level,
          rank: u.rank,
          elo: u.elo ?? 1000,
          unlockedComponents: u.unlockedComponents,
          achievements: u.achievements,
          stats: u.stats,
        });
        idMap.set(u.id, String(doc._id));
      }

      for (const r of seed.robots) {
        const mappedOwnerId = idMap.get(r.ownerId) || r.ownerId;
        const { id: oldRobotId, createdAt: _c, updatedAt: _u, ...rest } = r;
        const doc = await RobotModel.create({
          ...rest,
          ownerId: mappedOwnerId,
        });
        robotIdMap.set(oldRobotId, String(doc._id));
      }

      for (const cr of seed.challengeResults) {
        const { id: _ignored, createdAt: _c, ...rest } = cr;
        await ChallengeResultModel.create({
          ...rest,
          userId: idMap.get(cr.userId) || cr.userId,
          robotId: robotIdMap.get(cr.robotId) || cr.robotId,
        });
      }

      for (const bt of seed.battles) {
        const { id: _ignored, createdAt: _c, ...rest } = bt;
        await BattleModel.create({
          ...rest,
          playerUserId: idMap.get(bt.playerUserId) || bt.playerUserId,
          playerRobotId: robotIdMap.get(bt.playerRobotId) || bt.playerRobotId,
        });
      }
      console.log('[DB] Seeded DoomBot catalog, starter engineers, and community blueprints into MongoDB.');
    }
  } catch (err) {
    console.warn('[DB] Seed warning:', (err as Error).message);
  }
}

function sanitizeUser(u: StoredUser): UserProfile {
  const { passwordHash: _ignored, googleId: _gIgnored, ...profile } = u;
  return {
    ...profile,
    elo: profile.elo ?? 1000,
    storyProgress: profile.storyProgress || {
      highestUnlockedLevel: 1,
      completedLevels: [],
      bestScores: {},
      stars: {},
      bossDefeated: false,
    },
  };
}

function mapMongoStoredUser(doc: any): StoredUser {
  return {
    id: String(doc._id),
    username: doc.username,
    email: doc.email,
    googleId: doc.googleId || undefined,
    passwordHash: doc.passwordHash,
    avatarColor: doc.avatarColor,
    avatarIcon: doc.avatarIcon || 'initials',
    featuredRobotId: doc.featuredRobotId || '',
    bio: doc.bio,
    xp: doc.xp,
    level: doc.level,
    rank: doc.rank,
    elo: doc.elo ?? 1000,
    unlockedComponents: doc.unlockedComponents || [],
    achievements: doc.achievements || [],
    storyProgress: doc.storyProgress
      ? {
          highestUnlockedLevel: Number(doc.storyProgress.highestUnlockedLevel) || 1,
          completedLevels: Array.isArray(doc.storyProgress.completedLevels)
            ? doc.storyProgress.completedLevels.map((n: unknown) => Number(n)).filter((n: number) => Number.isFinite(n))
            : [],
          bestScores:
            doc.storyProgress.bestScores && typeof doc.storyProgress.bestScores === 'object'
              ? doc.storyProgress.bestScores
              : {},
          stars:
            doc.storyProgress.stars && typeof doc.storyProgress.stars === 'object'
              ? doc.storyProgress.stars
              : {},
          bossDefeated: Boolean(doc.storyProgress.bossDefeated),
        }
      : {
          highestUnlockedLevel: 1,
          completedLevels: [],
          bestScores: {},
          stars: {},
          bossDefeated: false,
        },
    stats: doc.stats,
    createdAt: new Date(doc.createdAt).toISOString(),
  };
}

function mapMongoRobot(d: any): StoredRobot {
  return {
    ...d,
    id: String(d._id),
    compileXpAwarded: Boolean(d.compileXpAwarded),
    createdAt: new Date(d.createdAt).toISOString(),
    updatedAt: new Date(d.updatedAt).toISOString(),
  } as unknown as StoredRobot;
}

export const dataStore = {
  // USERS
  async findUserByEmail(email: string): Promise<StoredUser | null> {
    const normalized = email.toLowerCase().trim();
    if (getMongoStatus()) {
      const doc = await UserModel.findOne({ email: normalized }).lean();
      return doc ? mapMongoStoredUser(doc) : null;
    }
    return localStore.getAll().users.find((u) => u.email.toLowerCase() === normalized) || null;
  },

  async findUserByUsername(username: string): Promise<StoredUser | null> {
    const normalized = username.toLowerCase().trim();
    if (getMongoStatus()) {
      const escaped = username.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const doc = await UserModel.findOne({ username: new RegExp(`^${escaped}$`, 'i') }).lean();
      return doc ? mapMongoStoredUser(doc) : null;
    }
    return localStore.getAll().users.find((u) => u.username.toLowerCase() === normalized) || null;
  },

  async findUserById(id: string): Promise<StoredUser | null> {
    if (getMongoStatus()) {
      if (!mongoose.Types.ObjectId.isValid(id)) return null;
      const doc = await UserModel.findById(id).lean().catch(() => null);
      return doc ? mapMongoStoredUser(doc) : null;
    }
    return localStore.getAll().users.find((u) => u.id === id) || null;
  },

  async createUser(input: { username: string; email: string; passwordHash: string; googleId?: string; avatarIcon?: UserProfile['avatarIcon'] }): Promise<UserProfile> {
    const level1Components = COMPONENT_CATALOG.filter((c) => c.unlockLevel <= 1).map((c) => c.id);
    const now = new Date().toISOString();

    if (getMongoStatus()) {
      const doc = await UserModel.create({
        username: input.username,
        email: input.email.toLowerCase(),
        passwordHash: input.passwordHash,
        avatarIcon: input.avatarIcon || 'initials',
        ...(input.googleId ? { googleId: input.googleId } : {}),
        unlockedComponents: level1Components,
        achievements: [],
        xp: 0,
        level: 1,
        rank: 'Rookie Engineer',
        elo: 1000,
      });
      return sanitizeUser(mapMongoStoredUser(doc.toObject()));
    }

    const user: StoredUser = {
      id: genId(),
      username: input.username,
      email: input.email.toLowerCase(),
      passwordHash: input.passwordHash,
      ...(input.googleId ? { googleId: input.googleId } : {}),
      avatarColor: '#A3E635',
      avatarIcon: input.avatarIcon || 'initials',
      featuredRobotId: '',
      bio: 'Robotics engineer building autonomous machines.',
      xp: 0,
      level: 1,
      rank: 'Rookie Engineer',
      elo: 1000,
      unlockedComponents: level1Components,
      achievements: [],
      stats: {
        totalRobots: 0,
        challengesCompleted: 0,
        battleVictories: 0,
        simulationMinutes: 0,
        bestEfficiency: 0,
      },
      createdAt: now,
    };
    localStore.getAll().users.push(user);
    localStore.commit();
    return sanitizeUser(user);
  },

  async updateUser(id: string, patch: Partial<StoredUser>): Promise<UserProfile | null> {
    if (getMongoStatus()) {
      if (!mongoose.Types.ObjectId.isValid(id)) return null;
      const doc = await UserModel.findByIdAndUpdate(id, { $set: patch }, { new: true }).lean();
      return doc ? sanitizeUser(mapMongoStoredUser(doc)) : null;
    }
    const db = localStore.getAll();
    const idx = db.users.findIndex((u) => u.id === id);
    if (idx === -1) return null;
    db.users[idx] = { ...db.users[idx], ...patch };
    localStore.commit();
    return sanitizeUser(db.users[idx]);
  },

  async updateUserEloDelta(id: string, delta: number): Promise<UserProfile | null> {
    const safeDelta = Number.isFinite(delta) ? Math.round(delta) : 0;
    if (getMongoStatus()) {
      if (!mongoose.Types.ObjectId.isValid(id)) return null;
      const doc = await UserModel.findByIdAndUpdate(
        id,
        [{ $set: { elo: { $max: [100, { $add: [{ $ifNull: ['$elo', 1000] }, safeDelta] }] } } }],
        { new: true }
      ).lean();
      return doc ? sanitizeUser(mapMongoStoredUser(doc)) : null;
    }
    const db = localStore.getAll();
    const idx = db.users.findIndex((u) => u.id === id);
    if (idx === -1) return null;
    db.users[idx].elo = Math.max(100, (db.users[idx].elo ?? 1000) + safeDelta);
    localStore.commit();
    return sanitizeUser(db.users[idx]);
  },

  async applyAtomicGamification(
    id: string,
    input: {
      xpDelta: number;
      robotsDelta?: number;
      battleVictoriesDelta?: number;
      simulationMinutesDelta?: number;
      bestEfficiencyCandidate?: number;
      challengesCompletedSet?: number;
      candidateAchievements: { id: string; xpBonus: number }[];
    }
  ): Promise<{
    user: UserProfile | null;
    newlyUnlockedAchievements: string[];
    leveledUp: boolean;
  }> {
    const safeXp = Math.max(0, Math.round(input.xpDelta));
    const newlyUnlockedAchievements: string[] = [];

    if (getMongoStatus()) {
      if (!mongoose.Types.ObjectId.isValid(id)) {
        return { user: null, newlyUnlockedAchievements: [], leveledUp: false };
      }
      const inc: Record<string, number> = {};
      if (safeXp > 0) inc.xp = safeXp;
      if (input.robotsDelta) inc['stats.totalRobots'] = input.robotsDelta;
      if (input.battleVictoriesDelta) inc['stats.battleVictories'] = input.battleVictoriesDelta;
      if (input.simulationMinutesDelta) {
        inc['stats.simulationMinutes'] = Math.round(input.simulationMinutesDelta * 10) / 10;
      }

      const updateOps: Record<string, unknown> = {};
      if (Object.keys(inc).length > 0) updateOps.$inc = inc;
      if (typeof input.bestEfficiencyCandidate === 'number' && input.bestEfficiencyCandidate > 0) {
        updateOps.$max = { 'stats.bestEfficiency': Math.round(input.bestEfficiencyCandidate) };
      }
      if (typeof input.challengesCompletedSet === 'number') {
        updateOps.$set = { 'stats.challengesCompleted': input.challengesCompletedSet };
      }

      const beforeDoc = await UserModel.findById(id).select('level').lean();
      if (!beforeDoc) return { user: null, newlyUnlockedAchievements: [], leveledUp: false };
      const prevLevel = beforeDoc.level;

      let doc =
        Object.keys(updateOps).length > 0
          ? await UserModel.findByIdAndUpdate(id, updateOps, { new: true }).lean()
          : await UserModel.findById(id).lean();
      if (!doc) return { user: null, newlyUnlockedAchievements: [], leveledUp: false };

      for (const ach of input.candidateAchievements) {
        const claimed = await UserModel.findOneAndUpdate(
          { _id: id, achievements: { $ne: ach.id } },
          {
            $addToSet: { achievements: ach.id },
            $inc: { xp: Math.max(0, Math.round(ach.xpBonus)) },
          },
          { new: true }
        ).lean();
        if (claimed) {
          doc = claimed;
          newlyUnlockedAchievements.push(ach.id);
        }
      }

      const levelInfo = computeLevelFromXp(doc.xp);
      const leveledUp = levelInfo.level > prevLevel;
      const unlockIds = COMPONENT_CATALOG.filter((c) => c.unlockLevel <= levelInfo.level).map((c) => c.id);
      const finalDoc = await UserModel.findByIdAndUpdate(
        id,
        {
          $set: {
            level: levelInfo.level,
            rank: levelInfo.rank,
          },
          $addToSet: { unlockedComponents: { $each: unlockIds } },
        },
        { new: true }
      ).lean();

      return {
        user: finalDoc ? sanitizeUser(mapMongoStoredUser(finalDoc)) : sanitizeUser(mapMongoStoredUser(doc)),
        newlyUnlockedAchievements,
        leveledUp,
      };
    }

    const db = localStore.getAll();
    const user = db.users.find((u) => u.id === id);
    if (!user) return { user: null, newlyUnlockedAchievements: [], leveledUp: false };

    const prevLevel = user.level;
    user.xp += safeXp;
    if (input.robotsDelta) user.stats.totalRobots += input.robotsDelta;
    if (input.battleVictoriesDelta) user.stats.battleVictories += input.battleVictoriesDelta;
    if (input.simulationMinutesDelta) {
      user.stats.simulationMinutes = Math.round((user.stats.simulationMinutes + input.simulationMinutesDelta) * 10) / 10;
    }
    if (typeof input.bestEfficiencyCandidate === 'number' && input.bestEfficiencyCandidate > user.stats.bestEfficiency) {
      user.stats.bestEfficiency = Math.round(input.bestEfficiencyCandidate);
    }
    if (typeof input.challengesCompletedSet === 'number') {
      user.stats.challengesCompleted = input.challengesCompletedSet;
    }

    for (const ach of input.candidateAchievements) {
      if (!user.achievements.includes(ach.id)) {
        user.achievements.push(ach.id);
        user.xp += Math.max(0, Math.round(ach.xpBonus));
        newlyUnlockedAchievements.push(ach.id);
      }
    }

    const levelInfo = computeLevelFromXp(user.xp);
    const leveledUp = levelInfo.level > prevLevel;
    user.level = levelInfo.level;
    user.rank = levelInfo.rank;
    const unlockedSet = new Set(user.unlockedComponents);
    for (const comp of COMPONENT_CATALOG) {
      if (comp.unlockLevel <= levelInfo.level) unlockedSet.add(comp.id);
    }
    user.unlockedComponents = Array.from(unlockedSet);

    localStore.commit();
    return { user: sanitizeUser(user), newlyUnlockedAchievements, leveledUp };
  },

  async listAllUsers(): Promise<UserProfile[]> {
    if (getMongoStatus()) {
      const docs = await UserModel.find().sort({ xp: -1 }).limit(100).lean();
      return docs.map((doc) => sanitizeUser(mapMongoStoredUser(doc)));
    }
    return localStore.getAll().users.map(sanitizeUser);
  },

  async listTopUsersByXp(limit = 25): Promise<UserProfile[]> {
    if (getMongoStatus()) {
      const docs = await UserModel.find().sort({ xp: -1 }).limit(limit).lean();
      return docs.map((doc) => sanitizeUser(mapMongoStoredUser(doc)));
    }
    return localStore.getAll().users.map(sanitizeUser).sort((a, b) => b.xp - a.xp).slice(0, limit);
  },

  async listTopUsersByChallenges(limit = 25): Promise<UserProfile[]> {
    if (getMongoStatus()) {
      const docs = await UserModel.find()
        .sort({ 'stats.challengesCompleted': -1, xp: -1 })
        .limit(limit)
        .lean();
      return docs.map((doc) => sanitizeUser(mapMongoStoredUser(doc)));
    }
    return localStore
      .getAll()
      .users.map(sanitizeUser)
      .sort((a, b) => b.stats.challengesCompleted - a.stats.challengesCompleted || b.xp - a.xp)
      .slice(0, limit);
  },

  async listTopUsersByElo(limit = 25): Promise<UserProfile[]> {
    if (getMongoStatus()) {
      const docs = await UserModel.find()
        .sort({ elo: -1, 'stats.battleVictories': -1, xp: -1 })
        .limit(limit)
        .lean();
      return docs.map((doc) => sanitizeUser(mapMongoStoredUser(doc)));
    }
    return localStore
      .getAll()
      .users.map(sanitizeUser)
      .sort((a, b) => (b.elo ?? 1000) - (a.elo ?? 1000) || b.stats.battleVictories - a.stats.battleVictories || b.xp - a.xp)
      .slice(0, limit);
  },

  async listTopEfficiencyResults(
    limit = 25
  ): Promise<{ userId: string; username: string; robotName: string; score: number; timeSec: number }[]> {
    if (getMongoStatus()) {
      const rows = await ChallengeResultModel.aggregate([
        { $match: { completed: true } },
        { $sort: { efficiencyScore: -1, timeSec: 1 } },
        {
          $group: {
            _id: '$userId',
            username: { $first: '$username' },
            robotName: { $first: '$robotName' },
            score: { $first: '$efficiencyScore' },
            timeSec: { $first: '$timeSec' },
          },
        },
        { $sort: { score: -1, timeSec: 1 } },
        { $limit: limit },
      ]);
      return rows.map((r: any) => ({
        userId: String(r._id),
        username: r.username || 'Engineer',
        robotName: r.robotName || 'Robot',
        score: r.score,
        timeSec: r.timeSec,
      }));
    }
    const best = new Map<string, { username: string; robotName: string; score: number; timeSec: number }>();
    for (const r of localStore.getAll().challengeResults) {
      if (!r.completed) continue;
      const cur = best.get(r.userId);
      if (!cur || r.efficiencyScore > cur.score || (r.efficiencyScore === cur.score && r.timeSec < cur.timeSec)) {
        best.set(r.userId, {
          username: r.username || 'Engineer',
          robotName: r.robotName || 'Robot',
          score: r.efficiencyScore,
          timeSec: r.timeSec,
        });
      }
    }
    return Array.from(best.entries())
      .map(([userId, val]) => ({ userId, ...val }))
      .sort((a, b) => b.score - a.score || a.timeSec - b.timeSec)
      .slice(0, limit);
  },

  async updateOwnerUsername(ownerId: string, username: string): Promise<void> {
    if (getMongoStatus()) {
      await RobotModel.updateMany({ ownerId }, { $set: { ownerUsername: username } });
      return;
    }
    const db = localStore.getAll();
    for (const r of db.robots) {
      if (r.ownerId === ownerId) r.ownerUsername = username;
    }
    localStore.commit();
  },

  // ROBOTS
  async listRobotsByOwner(ownerId: string): Promise<RobotDesign[]> {
    if (getMongoStatus()) {
      const docs = await RobotModel.find({ ownerId }).sort({ updatedAt: -1 }).lean();
      return docs.map(mapMongoRobot);
    }
    return localStore
      .getAll()
      .robots.filter((r) => r.ownerId === ownerId)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  },

  async listPublishedRobots(): Promise<RobotDesign[]> {
    if (getMongoStatus()) {
      const docs = await RobotModel.find({ isPublished: true }).sort({ likes: -1, createdAt: -1 }).lean();
      return docs.map(mapMongoRobot);
    }
    return localStore
      .getAll()
      .robots.filter((r) => r.isPublished)
      .sort((a, b) => b.likes - a.likes);
  },

  async findRobotById(id: string): Promise<StoredRobot | null> {
    if (getMongoStatus()) {
      if (!mongoose.Types.ObjectId.isValid(id)) return null;
      const d = await RobotModel.findById(id).lean().catch(() => null);
      return d ? mapMongoRobot(d) : null;
    }
    return localStore.getAll().robots.find((r) => r.id === id) || null;
  },

  async createRobot(robot: Omit<StoredRobot, 'id' | 'createdAt' | 'updatedAt'>): Promise<StoredRobot> {
    const now = new Date().toISOString();
    if (getMongoStatus()) {
      const doc = await RobotModel.create(robot);
      return mapMongoRobot(doc.toObject());
    }
    const created: StoredRobot = {
      ...robot,
      compileXpAwarded: Boolean(robot.compileXpAwarded),
      id: genId(),
      createdAt: now,
      updatedAt: now,
    };
    localStore.getAll().robots.push(created);
    localStore.commit();
    return created;
  },

  async updateRobot(id: string, patch: Partial<StoredRobot>): Promise<StoredRobot | null> {
    const now = new Date().toISOString();
    if (getMongoStatus()) {
      if (!mongoose.Types.ObjectId.isValid(id)) return null;
      const doc = await RobotModel.findByIdAndUpdate(id, { $set: patch }, { new: true }).lean();
      return doc ? mapMongoRobot(doc) : null;
    }
    const db = localStore.getAll();
    const idx = db.robots.findIndex((r) => r.id === id);
    if (idx === -1) return null;
    db.robots[idx] = { ...db.robots[idx], ...patch, updatedAt: now };
    localStore.commit();
    return db.robots[idx];
  },

  async claimRobotCompileXp(id: string): Promise<boolean> {
    if (getMongoStatus()) {
      if (!mongoose.Types.ObjectId.isValid(id)) return false;
      const doc = await RobotModel.findOneAndUpdate(
        { _id: id, compileXpAwarded: { $ne: true } },
        { $set: { compileXpAwarded: true } },
        { new: true }
      ).lean();
      return Boolean(doc);
    }
    const db = localStore.getAll();
    const robot = db.robots.find((r) => r.id === id);
    if (!robot || robot.compileXpAwarded) return false;
    robot.compileXpAwarded = true;
    localStore.commit();
    return true;
  },

  async toggleRobotLike(id: string, userId: string): Promise<{ robot: StoredRobot | null; liked: boolean }> {
    if (getMongoStatus()) {
      if (!mongoose.Types.ObjectId.isValid(id)) return { robot: null, liked: false };
      const added = await RobotModel.findOneAndUpdate(
        { _id: id, likedBy: { $ne: userId } },
        { $addToSet: { likedBy: userId }, $inc: { likes: 1 } },
        { new: true }
      ).lean();
      if (added) {
        return { robot: mapMongoRobot(added), liked: true };
      }
      const removed = await RobotModel.findOneAndUpdate(
        { _id: id, likedBy: userId },
        [
          {
            $set: {
              likedBy: {
                $filter: { input: '$likedBy', as: 'u', cond: { $ne: ['$$u', userId] } },
              },
              likes: { $max: [0, { $subtract: [{ $ifNull: ['$likes', 0] }, 1] }] },
            },
          },
        ],
        { new: true }
      ).lean();
      return { robot: removed ? mapMongoRobot(removed) : null, liked: false };
    }
    const db = localStore.getAll();
    const robot = db.robots.find((r) => r.id === id);
    if (!robot) return { robot: null, liked: false };
    const likedBy = new Set(robot.likedBy || []);
    let liked = false;
    if (likedBy.has(userId)) {
      likedBy.delete(userId);
    } else {
      likedBy.add(userId);
      liked = true;
    }
    robot.likedBy = Array.from(likedBy);
    robot.likes = Math.max(0, (robot.likes || 0) + (liked ? 1 : -1));
    robot.updatedAt = new Date().toISOString();
    localStore.commit();
    return { robot, liked };
  },

  async incrementRobotClones(id: string): Promise<void> {
    if (getMongoStatus()) {
      if (!mongoose.Types.ObjectId.isValid(id)) return;
      await RobotModel.findByIdAndUpdate(id, { $inc: { clonesCount: 1 } });
      return;
    }
    const db = localStore.getAll();
    const robot = db.robots.find((r) => r.id === id);
    if (!robot) return;
    robot.clonesCount = (robot.clonesCount || 0) + 1;
    localStore.commit();
  },

  async deleteRobot(id: string): Promise<boolean> {
    if (getMongoStatus()) {
      if (!mongoose.Types.ObjectId.isValid(id)) return false;
      const res = await RobotModel.findByIdAndDelete(id);
      return Boolean(res);
    }
    const db = localStore.getAll();
    const before = db.robots.length;
    db.robots = db.robots.filter((r) => r.id !== id);
    localStore.commit();
    return db.robots.length < before;
  },

  // CHALLENGES
  async saveChallengeResult(record: Omit<ChallengeResultRecord, 'id' | 'createdAt'>): Promise<ChallengeResultRecord> {
    const now = new Date().toISOString();
    if (getMongoStatus()) {
      const doc = await ChallengeResultModel.create(record);
      return { ...doc.toObject(), id: String(doc._id), createdAt: doc.createdAt.toISOString() } as unknown as ChallengeResultRecord;
    }
    const item: ChallengeResultRecord = { ...record, id: genId(), createdAt: now };
    localStore.getAll().challengeResults.push(item);
    localStore.commit();
    return item;
  },

  async listChallengeResultsByUser(userId: string): Promise<ChallengeResultRecord[]> {
    if (getMongoStatus()) {
      const docs = await ChallengeResultModel.find({ userId }).sort({ createdAt: -1 }).lean();
      return docs.map((d) => ({ ...d, id: String(d._id), createdAt: new Date(d.createdAt).toISOString() })) as unknown as ChallengeResultRecord[];
    }
    return localStore
      .getAll()
      .challengeResults.filter((c) => c.userId === userId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  },

  async listAllChallengeResults(): Promise<ChallengeResultRecord[]> {
    if (getMongoStatus()) {
      const docs = await ChallengeResultModel.find().sort({ efficiencyScore: -1 }).limit(200).lean();
      return docs.map((d) => ({ ...d, id: String(d._id), createdAt: new Date(d.createdAt).toISOString() })) as unknown as ChallengeResultRecord[];
    }
    return localStore.getAll().challengeResults;
  },

  // BATTLES
  async saveBattle(record: Omit<BattleRecord, 'id' | 'createdAt'>): Promise<BattleRecord> {
    const now = new Date().toISOString();
    if (getMongoStatus()) {
      const doc = await BattleModel.create(record);
      return { ...doc.toObject(), id: String(doc._id), createdAt: doc.createdAt.toISOString() } as unknown as BattleRecord;
    }
    const item: BattleRecord = { ...record, id: genId(), createdAt: now };
    localStore.getAll().battles.push(item);
    localStore.commit();
    return item;
  },

  async listBattlesByUser(userId: string): Promise<BattleRecord[]> {
    if (getMongoStatus()) {
      const docs = await BattleModel.find({ playerUserId: userId }).sort({ createdAt: -1 }).limit(30).lean();
      return docs.map((d) => ({ ...d, id: String(d._id), createdAt: new Date(d.createdAt).toISOString() })) as unknown as BattleRecord[];
    }
    return localStore
      .getAll()
      .battles.filter((b) => b.playerUserId === userId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  },

  // ACTIVITIES
  async addActivity(userId: string, activity: Omit<ActivityItem, 'id' | 'createdAt'>) {
    if (getMongoStatus()) {
      await ActivityModel.create({ userId, ...activity });
      return;
    }
    const db = localStore.getAll();
    if (!db.activities[userId]) db.activities[userId] = [];
    db.activities[userId].unshift({
      ...activity,
      id: genId(),
      createdAt: new Date().toISOString(),
    });
    db.activities[userId] = db.activities[userId].slice(0, 20);
    localStore.commit();
  },

  async getActivities(userId: string): Promise<ActivityItem[]> {
    if (getMongoStatus()) {
      const docs = await ActivityModel.find({ userId }).sort({ createdAt: -1 }).limit(20).lean();
      return docs.map((d: any) => ({
        id: String(d._id),
        type: d.type,
        title: d.title,
        subtitle: d.subtitle,
        xp: d.xp,
        createdAt: new Date(d.createdAt).toISOString(),
      }));
    }
    return localStore.getAll().activities[userId] || [];
  },

  sanitizeUser,
};
