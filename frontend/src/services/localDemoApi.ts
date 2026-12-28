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
  isAdminEmail,
  loginSchema,
  MAX_STORY_LEVEL,
  registerSchema,
  RobotDesign,
  STORY_LEVEL_MAP,
  STORY_LEVELS,
  StoryProgress,
  submitStoryResultSchema,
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
const DEMO_PW_PREFIX = 'db_h1:';
let memoryDbFallback: StandaloneDb | null = null;
const memoryStorageFallback = new Map<string, string>();

function makeId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function hashDemoPassword(raw: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < raw.length; i++) {
    const c = raw.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= c + i * 31;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `${DEMO_PW_PREFIX}${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

function verifyDemoPassword(stored: string, candidate: string): boolean {
  if (stored.startsWith(DEMO_PW_PREFIX)) {
    return stored === hashDemoPassword(candidate);
  }
  return stored === candidate;
}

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
  const demoLvl = computeLevelFromXp(1250);
  const demoUser: StandaloneUser = {
    id: 'local_user_kael',
    username: 'kael_robotics',
    email: 'kael@doombot.dev',
    password: hashDemoPassword('DoomBot!2026'),
    avatarColor: '#648CFF',
    bio: 'Autonomous pathfinding & combat robotics engineer.',
    xp: 1250,
    ...demoLvl,
    unlockedComponents: COMPONENT_CATALOG.filter((c) => c.unlockLevel <= demoLvl.level).map((c) => c.id),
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
  const err = new Error(message) as Error & {
    response?: AxiosResponse;
    config: AxiosRequestConfig;
    isDemoFallback?: boolean;
  };
  err.config = config;
  err.isDemoFallback = true;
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
  let body: Record<string, any> = {};
  if (typeof config.data === 'string') {
    const trimmed = config.data.trim();
    if (trimmed) {
      try {
        const parsed = JSON.parse(trimmed);
        body = parsed && typeof parsed === 'object' ? parsed : {};
      } catch {
        throw makeErr(400, 'Invalid JSON request body', config);
      }
    }
  } else if (config.data && typeof config.data === 'object') {
    body = config.data;
  }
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
      id: makeId('u'),
      username: uname,
      email,
      password: hashDemoPassword(parsed.data.password),
      avatarColor: '#648CFF',
      avatarIcon: parsed.data.avatarIcon || 'initials',
      bio: 'Robotics engineer building autonomous machines.',
      xp: 0,
      level: 1,
      rank: 'Rookie Engineer',
      elo: 1000,
      unlockedComponents: COMPONENT_CATALOG.filter((c) => c.unlockLevel <= 1).map((c) => c.id),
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
    if (!user || !verifyDemoPassword(user.password, parsed.data.password)) {
      throw makeErr(401, 'Invalid email or password', config);
    }
    if (!user.password.startsWith(DEMO_PW_PREFIX)) {
      user.password = hashDemoPassword(parsed.data.password);
      saveDb(db);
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
    if (!verifyDemoPassword(user.password, parsed.data.currentPassword)) {
      throw makeErr(401, 'Current password is incorrect', config);
    }
    user.password = hashDemoPassword(parsed.data.newPassword);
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
      id: makeId('bot'),
      ownerId: user.id,
      ownerUsername: user.username,
      name: body.name || 'DoomBot Prototype',
      description: body.description || '',
      chassisType,
      components: comps,
      appearance: body.appearance || APPEARANCE_PRESETS[0].appearance,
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
    const user = getCurrentUser(db, config);
    if (!user) throw makeErr(401, 'Unauthorized', config);
    const id = path.split('/')[2];
    const idx = db.robots.findIndex((r) => r.id === id);
    if (idx === -1) throw makeErr(404, 'Robot not found', config);
    const cur = db.robots[idx];
    if (cur.ownerId !== user.id) throw makeErr(403, 'You do not own this robot', config);
    const chassisType = body.chassisType || cur.chassisType;
    const comps = Array.isArray(body.components) ? body.components : cur.components;
    const updated: RobotDesign = {
      ...cur,
      ...body,
      id: cur.id,
      ownerId: cur.ownerId,
      ownerUsername: cur.ownerUsername,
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
    const user = getCurrentUser(db, config);
    if (!user) throw makeErr(401, 'Unauthorized', config);
    const id = path.split('/')[2];
    const target = db.robots.find((r) => r.id === id);
    if (!target) throw makeErr(404, 'Robot not found', config);
    if (target.ownerId !== user.id) throw makeErr(403, 'You do not own this robot', config);
    db.robots = db.robots.filter((r) => r.id !== id);
    user.stats.totalRobots = db.robots.filter((r) => r.ownerId === user.id).length;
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
      id: makeId('bot'),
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
    user.stats.totalRobots = db.robots.filter((r) => r.ownerId === user.id).length;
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
    const matchedRobot = db.robots.find((r) => r.id === body.robotId);
    const result: ChallengeResultRecord = {
      id: makeId('cr'),
      userId: user.id,
      username: user.username,
      robotId: body.robotId || '',
      robotName: matchedRobot?.name || body.robotName || 'DoomBot',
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
    const matchedRobot = db.robots.find((r) => r.id === body.playerRobotId);
    const battle: BattleRecord = {
      id: makeId('bat'),
      mode: body.mode || 'last_standing',
      playerUserId: user.id,
      playerUsername: user.username,
      playerRobotId: body.playerRobotId || '',
      playerRobotName: matchedRobot?.name || body.playerRobotName || 'DoomBot',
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

  if (method === 'POST' && path === '/assistant') {
    const promptText = String(body.prompt || '').toLowerCase();
    const isSumo = promptText.includes('sumo') || promptText.includes('heavy') || promptText.includes('ram');
    const isMaze = promptText.includes('maze') || promptText.includes('obstacle') || promptText.includes('wall');
    const isStrafe = promptText.includes('strafe') || promptText.includes('circle') || promptText.includes('orbit');
    if (isSumo) {
      return makeOk(
        {
          source: 'demo-local',
          reply:
            'For Sumo and center control, pair a heavy high-stability chassis with high-torque drive and hold the center ring before charging.',
          tips: [
            'Prioritize weight and stability so rival rams cause less knockback.',
            'Stay within 155px of the center dohyo until the opponent closes in.',
            'Trigger your tactical ability right before impact to absorb recoil.',
          ],
          suggestedChassis: 'body_heavy',
        },
        config
      );
    }
    if (isMaze) {
      return makeOk(
        {
          source: 'demo-local',
          reply:
            'Use dual proximity checks comparing Left vs Right distance sensors inside a forever loop to turn cleanly toward open corridors.',
          tips: [
            'Add a "when obstacle detected" handler as a fallback reverse-and-turn recovery.',
            'Lower forward speed near tight turns to reduce wall collisions.',
          ],
        },
        config
      );
    }
    if (isStrafe) {
      return makeOk(
        {
          source: 'demo-local',
          reply:
            'Circle-strafing keeps you off the opponent weapon line while maintaining lock-on with ranged weapons.',
          tips: [
            'Combine orbit enemy with an enemy-within strike check calibrated to your weapon range.',
            'Trigger shield or dash automatically when HP drops below 45%.',
          ],
        },
        config
      );
    }
    return makeOk(
      {
        source: 'demo-local',
        reply:
          'Balance speed, hull durability, and weapon range for the selected arena mode. Running in offline demo mode — connect a backend for live Gemini suggestions.',
        tips: [
          'Equip at least one distance sensor so autonomous Blockly logic can react to walls and rivals.',
          'Keep your primary attack distance below your weapon range to avoid wasted shots.',
          'Save your Workshop changes before entering the Battle Arena.',
        ],
      },
      config
    );
  }

  if (method === 'POST' && path === '/battle/analyze') {
    const winner = body.winner || 'draw';
    const matchMode = String(body.mode || 'last_standing').replace(/_/g, ' ');
    const tel = body.telemetry || {};
    const damageDealt = Number(tel.damageDealt || 0);
    const damageTaken = Number(tel.damageTaken || 0);
    const headline =
      winner === 'player'
        ? `Strong ${matchMode} Victory`
        : winner === 'draw'
          ? `Close ${matchMode} Draw`
          : `Tactical Review — ${matchMode}`;
    const upgrades: string[] = [];
    if (damageTaken > damageDealt) {
      upgrades.push('Increase hull durability or add a shield/brace ability to survive sustained exchanges.');
    }
    if (Number(tel.shotsMissed || 0) > Number(tel.shotsHit || 0)) {
      upgrades.push('Tighten your Blockly strike distance threshold to match your equipped weapon range.');
    }
    if (upgrades.length === 0) {
      upgrades.push('Experiment with Circle Strafer or Aggressive Brawler presets in Programming Studio.');
      upgrades.push('Test a higher-mobility chassis or secondary weapon for better pressure in sudden death.');
    }
    return makeOk(
      {
        source: 'demo-local',
        headline,
        analysis:
          winner === 'player'
            ? `You outscored ${body.opponentName || 'your rival'} (${body.playerScore ?? 0} vs ${body.opponentScore ?? 0}) in ${matchMode}.`
            : `Final score was ${body.playerScore ?? 0} vs ${body.opponentScore ?? 0} against ${body.opponentName || 'your rival'}. Tuning engagement range and mobility will help turn the rematch.`,
        upgrades,
      },
      config
    );
  }

  if (method === 'GET' && path === '/story') {
    const user = getCurrentUser(db, config);
    if (!user) throw makeErr(401, 'Unauthorized', config);
    const progress: StoryProgress = user.storyProgress || {
      highestUnlockedLevel: 1,
      completedLevels: [],
      bestScores: {},
      bossDefeated: false,
    };
    if (isAdminEmail(user.email)) {
      progress.highestUnlockedLevel = MAX_STORY_LEVEL;
    }
    return makeOk({ progress, levels: STORY_LEVELS, isAdmin: isAdminEmail(user.email) }, config);
  }

  if (method === 'POST' && path === '/story/submit') {
    const user = getCurrentUser(db, config);
    if (!user) throw makeErr(401, 'Unauthorized', config);
    const parsed = submitStoryResultSchema.safeParse(body);
    if (!parsed.success) throw makeErr(400, parsed.error.issues[0]?.message || 'Invalid story submission', config);

    const levelDef = STORY_LEVEL_MAP[parsed.data.level];
    if (!levelDef) throw makeErr(404, 'Story level not found', config);

    const prev: StoryProgress = user.storyProgress || {
      highestUnlockedLevel: 1,
      completedLevels: [],
      bestScores: {},
      stars: {},
      bossDefeated: false,
    };
    if (!isAdminEmail(user.email) && parsed.data.level > prev.highestUnlockedLevel) {
      throw makeErr(403, `Level ${parsed.data.level} is locked.`, config);
    }

    const completed = new Set(prev.completedLevels);
    const bestScores = { ...prev.bestScores };
    const stars = { ...(prev.stars || {}) };
    const alreadyCleared = completed.has(parsed.data.level);
    let xpEarned = 0;
    let earnedStars = 0;
    let firstClear = false;
    let highestUnlockedLevel = prev.highestUnlockedLevel;

    if (parsed.data.winner === 'player') {
      if (!alreadyCleared) {
        firstClear = true;
        xpEarned = levelDef.xpReward;
        completed.add(parsed.data.level);
      } else {
        xpEarned = Math.round(levelDef.xpReward * 0.25);
      }
      if (parsed.data.level < MAX_STORY_LEVEL) {
        highestUnlockedLevel = Math.max(highestUnlockedLevel, parsed.data.level + 1);
      }
      earnedStars = 1;
      if (parsed.data.playerHealthRemaining >= 50) earnedStars = 2;
      if (
        (parsed.data.durationSec <= levelDef.timeLimitSec * 0.5 || parsed.data.controlMode === 'autonomous') &&
        parsed.data.playerHealthRemaining >= 50
      ) {
        earnedStars = 3;
      } else if (parsed.data.durationSec <= levelDef.timeLimitSec * 0.5 || parsed.data.controlMode === 'autonomous') {
        earnedStars = Math.max(earnedStars, 2);
      }
      const key = String(parsed.data.level);
      bestScores[key] = Math.max(bestScores[key] ?? 0, Math.round(parsed.data.playerScore));
      stars[key] = Math.max(stars[key] ?? 0, earnedStars);
      user.stats.battleVictories += 1;
    } else if (parsed.data.winner === 'draw') {
      xpEarned = 60;
    } else {
      xpEarned = 30;
    }

    const updatedProgress: StoryProgress = {
      highestUnlockedLevel,
      completedLevels: Array.from(completed).sort((a, b) => a - b),
      bestScores,
      stars,
      bossDefeated: prev.bossDefeated || completed.has(MAX_STORY_LEVEL),
    };
    user.storyProgress = updatedProgress;
    user.xp += xpEarned;
    const lvlInfo = computeLevelFromXp(user.xp);
    user.level = lvlInfo.level;
    user.rank = lvlInfo.rank;
    const newlyUnlocked: string[] = [];
    if (parsed.data.winner === 'player' && parsed.data.level === MAX_STORY_LEVEL && !user.achievements.includes('ach_story_clear')) {
      user.achievements.push('ach_story_clear');
      newlyUnlocked.push('ach_story_clear');
    }
    saveDb(db);
    const { password: _pw, ...safeUser } = user;
    return makeOk(
      {
        progress: updatedProgress,
        xpEarned,
        earnedStars,
        firstClear,
        isFinalBossClear: parsed.data.winner === 'player' && parsed.data.level === MAX_STORY_LEVEL,
        gamification: {
          user: safeUser,
          newlyUnlockedAchievements: newlyUnlocked,
          leveledUp: false,
        },
      },
      config
    );
  }

  if (method === 'GET' && path === '/billing/plans') {
    return makeOk(
      {
        configured: false,
        subscriptionsConfigured: false,
        keyId: null,
        currency: 'INR',
        supportPresets: [
          { id: 'coffee_49', label: 'Espresso', amountInr: 49, amountPaise: 4900, description: 'Late-night bug fixes.' },
          { id: 'coffee_99', label: 'Fuel', amountInr: 99, amountPaise: 9900, description: 'Keeps servers humming.' },
          { id: 'coffee_199', label: 'Arena Boost', amountInr: 199, amountPaise: 19900, description: 'Multiplayer hosting.' },
          { id: 'coffee_499', label: 'Builder', amountInr: 499, amountPaise: 49900, description: 'New 3D parts & arenas.' },
        ],
      },
      config
    );
  }

  throw makeErr(404, `Endpoint ${path} requires a live backend server (VITE_API_URL).`, config);
}
