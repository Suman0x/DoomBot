import type { AxiosRequestConfig, AxiosResponse } from 'axios';
import {
  ACHIEVEMENTS,
  APPEARANCE_PRESETS,
  BattleRecord,
  calculateRobotStats,
  CHALLENGES,
  ChallengeResultRecord,
  changePasswordSchema,
  COMPONENT_CATALOG,
  computeLevelFromXp,
  loginSchema,
  registerSchema,
  RobotDesign,
  updateProfileSchema,
  UserProfile,
} from '@doombot/shared';

interface StandaloneUser extends UserProfile {
  password: string;
}

interface StandaloneDb {
  users: StandaloneUser[];
  robots: RobotDesign[];
  challenges: ChallengeResultRecord[];
  battles: BattleRecord[];
}

const STORAGE_KEY = 'doombot_standalone_db_v1';
let memoryDbFallback: StandaloneDb | null = null;
const memoryStorageFallback = new Map<string, string>();

function safeGetStorage(key: string): string | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage.getItem(key) : memoryStorageFallback.get(key) ?? null;
  } catch {
    return memoryStorageFallback.get(key) ?? null;
  }
}

function makeDefaultProgram() {
  return {
    workspaceJson: { blocks: { languageVersion: 0, blocks: [] } },
    compiled: {
      version: 1,
      onStart: [
        {
          id: 'st_forever',
          type: 'FOREVER' as const,
          body: [{ id: 'st_fwd', type: 'MOVE_FORWARD' as const, speed: 78 }],
        },
      ],
      onObstacle: [],
      onLowBattery: [],
      variables: [],
      blockCount: 2,
    },
    updatedAt: new Date().toISOString(),
  };
}

function buildInitialDb(): StandaloneDb {
  const now = new Date().toISOString();
  const allComponents = COMPONENT_CATALOG.map((c) => c.id);
  const demoUser: StandaloneUser = {
    id: 'local_user_kael',
    username: 'kael_robotics',
    email: 'kael@doombot.dev',
    password: 'DoomBot!2026',
    avatarColor: '#648CFF',
    bio: 'Autonomous pathfinding & combat robotics engineer.',
    xp: 1250,
    ...computeLevelFromXp(1250),
    unlockedComponents: allComponents,
    achievements: ['ach_first_robot', 'ach_first_program'],
    stats: { totalRobots: 1, challengesCompleted: 2, battleVictories: 3, simulationMinutes: 40, bestEfficiency: 92 },
    createdAt: now,
  };
  const comps: RobotDesign['components'] = [
    { instanceId: 'sc1', componentId: 'move_turbo_motor', slotId: 'slot_wl', x: -54, y: 12, rotation: 0 },
    { instanceId: 'sc2', componentId: 'move_turbo_motor', slotId: 'slot_wr', x: 54, y: 12, rotation: 0 },
    { instanceId: 'sc3', componentId: 'weapon_plasma_laser', slotId: 'slot_front', x: 0, y: -74, rotation: 0 },
    { instanceId: 'sc4', componentId: 'sensor_camera', slotId: 'slot_top', x: 0, y: -8, rotation: 0 },
  ];
  const sampleBot: RobotDesign = {
    id: 'local_bot_valkyrie',
    ownerId: demoUser.id,
    ownerUsername: demoUser.username,
    name: 'Valkyrie MK-IV',
    description: 'High-speed plasma interceptor ready for arena deployment.',
    chassisType: 'body_racing',
    components: comps,
    appearance: {
      primaryColor: '#1E293B',
      secondaryColor: '#334155',
      ledColor: '#60A5FA',
      eyeStyle: 'tactical',
      skin: 'brushed_titanium',
      accessory: 'spoiler',
      visualEffect: 'thruster_trail',
    },
    stats: calculateRobotStats('body_racing', comps),
    program: makeDefaultProgram(),
    isPublished: true,
    likes: 12,
    likedBy: [],
    clonesCount: 4,
    createdAt: now,
    updatedAt: now,
  };
  return { users: [demoUser], robots: [sampleBot], challenges: [], battles: [] };
}

function loadDb(): StandaloneDb {
  try {
    const raw = safeGetStorage(STORAGE_KEY);
    if (raw) return JSON.parse(raw) as StandaloneDb;
  } catch {
    // ignore corrupt storage
  }
  if (memoryDbFallback) return memoryDbFallback;
  const initial = buildInitialDb();
  saveDb(initial);
  return initial;
}

function saveDb(db: StandaloneDb) {
  memoryDbFallback = db;
  const serialized = JSON.stringify(db);
  memoryStorageFallback.set(STORAGE_KEY, serialized);
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(STORAGE_KEY, serialized);
  } catch {
    // ignore storage quota / privacy errors
  }
}

function sanitize(u: StandaloneUser): UserProfile {
  const { password: _pw, ...profile } = u;
  return profile;
}

function makeErr(status: number, message: string, config: AxiosRequestConfig) {
  const err = new Error(message) as Error & { response?: AxiosResponse; config: AxiosRequestConfig };
  err.config = config;
  err.response = {
    status,
    statusText: String(status),
    headers: {},
    config: config as AxiosResponse['config'],
    data: { message },
  };
  return err;
}

function makeOk<T>(data: T, config: AxiosRequestConfig, status = 200): AxiosResponse<T> {
  return {
    data,
    status,
    statusText: 'OK',
    headers: {},
    config: config as AxiosResponse['config'],
  };
}

function getCurrentUser(db: StandaloneDb, config: AxiosRequestConfig): StandaloneUser | null {
  const authHeader = (config.headers?.Authorization || config.headers?.authorization || '') as string;
  const localToken = safeGetStorage('doombot_token') || '';
  const token = authHeader.replace(/^Bearer\s+/i, '').trim() || localToken;
  if (!token.startsWith('local_tok_')) return null;
  const userId = token.slice('local_tok_'.length);
  return db.users.find((u) => u.id === userId) || null;
}

export async function handleLocalDemoRequest(config: AxiosRequestConfig): Promise<AxiosResponse> {
  const db = loadDb();
  const method = (config.method || 'GET').toUpperCase();
  const rawUrl = (config.url || '').split('?')[0].replace(/^https?:\/\/[^/]+/, '').replace(/^\/api/, '');
  const path = rawUrl.startsWith('/') ? rawUrl : `/${rawUrl}`;
  const body = typeof config.data === 'string' ? JSON.parse(config.data || '{}') : config.data || {};
  const now = new Date().toISOString();

  if (method === 'GET' && path === '/auth/providers') {
    return makeOk({ googleEnabled: false, googleClientId: '' }, config);
  }

  if (method === 'POST' && path === '/auth/google') {
    throw makeErr(400, 'Google Sign-In requires a live backend with GOOGLE_CLIENT_ID configured.', config);
  }

  if (method === 'POST' && path === '/auth/register') {
    const parsed = registerSchema.safeParse(body);
    if (!parsed.success) throw makeErr(400, parsed.error.errors[0]?.message || 'Validation failed', config);
    const email = parsed.data.email.toLowerCase().trim();
    const uname = parsed.data.username.trim();
    if (db.users.some((u) => u.email.toLowerCase() === email)) {
      throw makeErr(409, 'An account with this email already exists', config);
    }
    if (db.users.some((u) => u.username.toLowerCase() === uname.toLowerCase())) {
      throw makeErr(409, 'This username is already taken', config);
    }
    const newUser: StandaloneUser = {
      id: `u_${Date.now().toString(36)}`,
      username: uname,
      email,
      password: parsed.data.password,
      avatarColor: '#648CFF',
      bio: 'Robotics engineer building autonomous machines.',
      xp: 0,
      level: 1,
      rank: 'Rookie Engineer',
      elo: 1000,
      unlockedComponents: COMPONENT_CATALOG.map((c) => c.id),
      achievements: [],
      stats: { totalRobots: 0, challengesCompleted: 0, battleVictories: 0, simulationMinutes: 0, bestEfficiency: 0 },
      createdAt: now,
    };
    db.users.push(newUser);
    saveDb(db);
    return makeOk({ token: `local_tok_${newUser.id}`, user: sanitize(newUser) }, config, 201);
  }

  if (method === 'POST' && path === '/auth/login') {
    const parsed = loginSchema.safeParse(body);
    if (!parsed.success) throw makeErr(400, parsed.error.errors[0]?.message || 'Invalid credentials', config);
    const email = parsed.data.email.toLowerCase().trim();
    const user = db.users.find((u) => u.email.toLowerCase() === email);
    if (!user || user.password !== parsed.data.password) {
      throw makeErr(401, 'Invalid email or password', config);
    }
    return makeOk({ token: `local_tok_${user.id}`, user: sanitize(user) }, config);
  }

  if (method === 'GET' && path === '/auth/me') {
    const user = getCurrentUser(db, config);
    if (!user) throw makeErr(401, 'Unauthorized', config);
    return makeOk({ user: sanitize(user) }, config);
  }

  if (method === 'PATCH' && path === '/auth/profile') {
    const user = getCurrentUser(db, config);
    if (!user) throw makeErr(401, 'Unauthorized', config);
    const parsed = updateProfileSchema.safeParse(body);
    if (!parsed.success) throw makeErr(400, parsed.error.errors[0]?.message || 'Validation failed', config);
    if (typeof parsed.data.bio === 'string') user.bio = parsed.data.bio;
    if (typeof parsed.data.avatarColor === 'string') user.avatarColor = parsed.data.avatarColor;
    if (typeof parsed.data.avatarIcon === 'string') user.avatarIcon = parsed.data.avatarIcon;
    if (typeof parsed.data.featuredRobotId === 'string') user.featuredRobotId = parsed.data.featuredRobotId;
    if (typeof parsed.data.username === 'string') {
      const taken = db.users.find((u) => u.username.toLowerCase() === parsed.data.username!.toLowerCase());
      if (taken && taken.id !== user.id) throw makeErr(409, 'Username already taken', config);
      user.username = parsed.data.username;
      for (const r of db.robots) {
        if (r.ownerId === user.id) r.ownerUsername = user.username;
      }
    }
    saveDb(db);
    return makeOk({ user: sanitize(user) }, config);
  }

  if (method === 'POST' && path === '/auth/change-password') {
    const user = getCurrentUser(db, config);
    if (!user) throw makeErr(401, 'Unauthorized', config);
    const parsed = changePasswordSchema.safeParse(body);
    if (!parsed.success) throw makeErr(400, parsed.error.errors[0]?.message || 'Validation failed', config);
    if (user.password !== parsed.data.currentPassword) throw makeErr(401, 'Current password is incorrect', config);
    user.password = parsed.data.newPassword;
    saveDb(db);
    return makeOk({ updated: true }, config);
  }

  if (method === 'GET' && path.startsWith('/users/')) {
    const uname = decodeURIComponent(path.slice('/users/'.length)).toLowerCase();
    const target = db.users.find((u) => u.username.toLowerCase() === uname);
    if (!target) throw makeErr(404, 'Engineer not found', config);
    const robots = db.robots.filter((r) => r.ownerId === target.id && r.isPublished);
    const featuredRobot =
      (target.featuredRobotId ? robots.find((r) => r.id === target.featuredRobotId) : null) || robots[0] || null;
    const recentBattles = db.battles.filter((b) => b.playerUserId === target.id).slice(0, 6);
    const { email: _email, ...publicUser } = sanitize(target);
    return makeOk({ profile: publicUser, robots, featuredRobot, recentBattles }, config);
  }

  if (method === 'GET' && path === '/components') {
    return makeOk({ components: COMPONENT_CATALOG }, config);
  }

  if (method === 'GET' && path === '/robots') {
    const user = getCurrentUser(db, config);
    if (!user) throw makeErr(401, 'Unauthorized', config);
    return makeOk({ robots: db.robots.filter((r) => r.ownerId === user.id) }, config);
  }

  if (method === 'GET' && path === '/robots/explore') {
    return makeOk({ robots: db.robots.filter((r) => r.isPublished) }, config);
  }

  if (method === 'GET' && path.startsWith('/robots/')) {
    const id = path.split('/')[2];
    const bot = db.robots.find((r) => r.id === id);
    if (!bot) throw makeErr(404, 'Robot not found', config);
    return makeOk({ robot: bot }, config);
  }

  if (method === 'POST' && path === '/robots') {
    const user = getCurrentUser(db, config);
    if (!user) throw makeErr(401, 'Unauthorized', config);
    const comps = Array.isArray(body.components) ? body.components : [];
    const chassisType = body.chassisType || 'body_basic';
    const robot: RobotDesign = {
      id: `bot_${Date.now().toString(36)}`,
      ownerId: user.id,
      ownerUsername: user.username,
      name: body.name || 'DoomBot Prototype',
      description: body.description || '',
      chassisType,
      components: comps,
      appearance: body.appearance || APPEARANCE_PRESETS[0],
      stats: calculateRobotStats(chassisType, comps),
      program: body.program || makeDefaultProgram(),
      isPublished: Boolean(body.isPublished),
      likes: 0,
      likedBy: [],
      clonesCount: 0,
      createdAt: now,
      updatedAt: now,
    };
    db.robots.unshift(robot);
    user.stats.totalRobots = db.robots.filter((r) => r.ownerId === user.id).length;
    saveDb(db);
    return makeOk({ robot }, config, 201);
  }

  if (method === 'PUT' && path.startsWith('/robots/')) {
    const id = path.split('/')[2];
    const idx = db.robots.findIndex((r) => r.id === id);
    if (idx === -1) throw makeErr(404, 'Robot not found', config);
    const cur = db.robots[idx];
    const chassisType = body.chassisType || cur.chassisType;
    const comps = Array.isArray(body.components) ? body.components : cur.components;
    const updated: RobotDesign = {
      ...cur,
      ...body,
      chassisType,
      components: comps,
      stats: calculateRobotStats(chassisType, comps),
      updatedAt: now,
    };
    db.robots[idx] = updated;
    saveDb(db);
    return makeOk({ robot: updated }, config);
  }

  if (method === 'DELETE' && path.startsWith('/robots/')) {
    const id = path.split('/')[2];
    db.robots = db.robots.filter((r) => r.id !== id);
    saveDb(db);
    return makeOk({ success: true }, config);
  }

  if (method === 'POST' && path.match(/^\/robots\/[^/]+\/clone$/)) {
    const user = getCurrentUser(db, config);
    if (!user) throw makeErr(401, 'Unauthorized', config);
    const id = path.split('/')[2];
    const src = db.robots.find((r) => r.id === id);
    if (!src) throw makeErr(404, 'Robot not found', config);
    src.clonesCount += 1;
    const cloned: RobotDesign = {
      ...src,
      id: `bot_${Date.now().toString(36)}`,
      ownerId: user.id,
      ownerUsername: user.username,
      name: `${src.name} Remix`,
      isPublished: false,
      likes: 0,
      likedBy: [],
      createdAt: now,
      updatedAt: now,
    };
    db.robots.unshift(cloned);
    saveDb(db);
    return makeOk({ robot: cloned }, config, 201);
  }

  if (method === 'POST' && path.match(/^\/robots\/[^/]+\/like$/)) {
    const user = getCurrentUser(db, config);
    if (!user) throw makeErr(401, 'Unauthorized', config);
    const id = path.split('/')[2];
    const bot = db.robots.find((r) => r.id === id);
    if (!bot) throw makeErr(404, 'Robot not found', config);
    const likedBy = bot.likedBy ?? [];
    const has = likedBy.includes(user.id);
    bot.likedBy = has ? likedBy.filter((x) => x !== user.id) : [...likedBy, user.id];
    bot.likes = bot.likedBy.length;
    saveDb(db);
    return makeOk({ robot: bot }, config);
  }

  if (method === 'GET' && path === '/challenges') {
    return makeOk({ challenges: CHALLENGES }, config);
  }

  if (method === 'GET' && path === '/challenges/results') {
    const user = getCurrentUser(db, config);
    return makeOk({ results: user ? db.challenges.filter((c) => c.userId === user.id) : [] }, config);
  }

  if (method === 'POST' && path === '/challenges/submit') {
    const user = getCurrentUser(db, config);
    if (!user) throw makeErr(401, 'Unauthorized', config);
    const ch = CHALLENGES.find((c) => c.id === body.challengeId);
    const xpEarned = body.completed ? ch?.xpReward ?? 150 : 25;
    user.xp += xpEarned;
    Object.assign(user, computeLevelFromXp(user.xp));
    if (body.completed) user.stats.challengesCompleted += 1;
    const result: ChallengeResultRecord = {
      id: `cr_${Date.now().toString(36)}`,
      userId: user.id,
      username: user.username,
      robotId: body.robotId || '',
      robotName: 'DoomBot',
      challengeId: body.challengeId || '',
      completed: Boolean(body.completed),
      timeSec: body.timeSec || 10,
      distancePx: body.distancePx || 500,
      collisions: body.collisions || 0,
      batteryUsedPct: body.batteryUsedPct || 20,
      efficiencyScore: body.efficiencyScore || 85,
      xpEarned,
      suggestions: ['Completed in standalone browser mode.'],
      createdAt: now,
    };
    db.challenges.unshift(result);
    saveDb(db);
    return makeOk({ result, gamification: { xpEarned, user: sanitize(user) } }, config, 201);
  }

  if (method === 'POST' && path === '/battles/submit') {
    const user = getCurrentUser(db, config);
    if (!user) throw makeErr(401, 'Unauthorized', config);
    const xpEarned = body.winner === 'player' ? 180 : body.winner === 'draw' ? 75 : 35;
    user.xp += xpEarned;
    Object.assign(user, computeLevelFromXp(user.xp));
    if (body.winner === 'player') user.stats.battleVictories += 1;
    const battle: BattleRecord = {
      id: `bat_${Date.now().toString(36)}`,
      mode: body.mode || 'last_standing',
      playerUserId: user.id,
      playerUsername: user.username,
      playerRobotId: body.playerRobotId || '',
      playerRobotName: 'DoomBot',
      opponentName: body.opponentName || 'AI',
      isMultiplayer: false,
      winner: body.winner || 'draw',
      playerScore: body.playerScore || 0,
      opponentScore: body.opponentScore || 0,
      playerHealthRemaining: body.playerHealthRemaining || 0,
      durationSec: body.durationSec || 20,
      xpEarned,
      logs: body.logs || [],
      createdAt: now,
    };
    db.battles.unshift(battle);
    saveDb(db);
    return makeOk({ battle, gamification: { xpEarned, user: sanitize(user) } }, config, 201);
  }

  if (method === 'GET' && path === '/battles') {
    const user = getCurrentUser(db, config);
    return makeOk({ battles: user ? db.battles.filter((b) => b.playerUserId === user.id) : [] }, config);
  }

  if (method === 'GET' && path === '/dashboard') {
    const user = getCurrentUser(db, config);
    if (!user) throw makeErr(401, 'Unauthorized', config);
    const myBots = db.robots.filter((r) => r.ownerId === user.id);
    return makeOk(
      {
        user: sanitize(user),
        levelProgress: computeLevelFromXp(user.xp),
        robots: myBots.slice(0, 6),
        totalRobotsCount: myBots.length,
        dailyChallenges: CHALLENGES.slice(0, 3).map((c) => ({
          id: c.id,
          title: c.title,
          difficulty: c.difficulty,
          xpReward: c.xpReward,
          completed: false,
        })),
        recentAchievements: ACHIEVEMENTS.filter((a) => user.achievements.includes(a.id)).slice(-4),
        recentActivity: [],
        trendingRobots: db.robots.filter((r) => r.isPublished).slice(0, 4),
      },
      config
    );
  }

  if (method === 'GET' && path === '/leaderboards') {
    const sorted = [...db.users].sort((a, b) => b.xp - a.xp);
    return makeOk(
      {
        global: sorted.map((u, i) => ({ position: i + 1, ...sanitize(u) })),
        challenge: sorted.map((u, i) => ({ position: i + 1, ...sanitize(u), challengesCompleted: u.stats.challengesCompleted })),
        battle: sorted.map((u, i) => ({ position: i + 1, ...sanitize(u), elo: u.elo ?? 1000, battleVictories: u.stats.battleVictories })),
        efficiency: [],
      },
      config
    );
  }

  throw makeErr(404, `Endpoint ${path} requires a live backend server (VITE_API_URL).`, config);
}
