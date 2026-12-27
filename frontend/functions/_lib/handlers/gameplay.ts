import { z } from 'zod';
import {
  ACHIEVEMENTS,
  CHALLENGE_MAP,
  CHALLENGES,
  computeLevelFromXp,
  isAdminEmail,
  MAX_STORY_LEVEL,
  STORY_LEVEL_MAP,
  STORY_LEVELS,
  type StoryProgress,
  submitBattleSchema,
  submitChallengeSchema,
  submitStoryResultSchema,
} from '@doombot/shared';
import type { ApiContext } from '../types';
import {
  analyzeBattleOutcome,
  analyzeStudioProgram,
  generateAssistantAdvice,
  synthesizeStudioStrategy,
} from '../ai';
import { awardXpAndCheckProgress } from '../gamification';
import { HttpError, jsonResponse, readJsonBody } from '../http';
import { ensureStarterSeed, mapMongoRobot, mapMongoUser, sanitizeUser, toObjectId } from '../mongo';

const MAX_CHALLENGE_DURATION_SEC = 600;
const MAX_BATTLE_DURATION_SEC = 600;
const MAX_SIMULATION_MINUTES_PER_SUBMISSION = 10;
const MAX_CHALLENGE_XP = 300;
const MAX_SINGLE_PLAYER_BATTLE_XP = 180;

const assistantRequestSchema = z.object({
  prompt: z.string().trim().min(1, 'Prompt is required').max(1000, 'Prompt must be at most 1000 characters'),
  robotId: z.string().max(64).optional(),
});

const studioNlToBlocksRequestSchema = z.object({
  prompt: z.string().trim().min(1, 'Prompt is required').max(600, 'Prompt must be at most 600 characters'),
  robotId: z.string().max(64).optional(),
});

const studioAnalyzeRequestSchema = z.object({
  code: z.string().trim().min(1, 'Code text is required').max(6000, 'Code must be at most 6000 characters'),
  warnings: z.array(z.string().max(300)).max(20).optional().default([]),
  robotId: z.string().max(64).optional(),
});

const battleAnalyzeRequestSchema = z.object({
  winner: z.enum(['player', 'opponent', 'draw']).optional().default('draw'),
  mode: z.string().trim().max(64).optional().default('last_standing'),
  environment: z.string().trim().max(64).optional(),
  playerScore: z.number().finite().min(0).max(1_000_000).optional().default(0),
  opponentScore: z.number().finite().min(0).max(1_000_000).optional().default(0),
  opponentName: z.string().trim().max(80).optional().default('Rival'),
  telemetry: z
    .record(z.number().finite())
    .refine((obj) => Object.keys(obj).length <= 32, 'Too many telemetry fields')
    .optional()
    .default({}),
  robotId: z.string().max(64).optional(),
});

async function loadAccessibleRobot(ctx: ApiContext, robotId?: string) {
  if (!robotId) return null;
  const robotOid = toObjectId(robotId);
  if (!robotOid) return null;
  const robotDoc = await ctx.db.collection('robots').findOne({ _id: robotOid });
  if (!robotDoc) return null;
  const robot = mapMongoRobot(robotDoc);
  if (!robot.isPublished && robot.ownerId !== ctx.userId) {
    throw new HttpError(403, 'Access denied to private robot design');
  }
  return robot;
}

export async function handleDashboard(ctx: ApiContext): Promise<Response> {
  if (!ctx.userId) throw new HttpError(401, 'Unauthorized');
  const oid = toObjectId(ctx.userId);
  if (!oid) throw new HttpError(401, 'Unauthorized');

  const userDoc = await ctx.db.collection('users').findOne({ _id: oid });
  if (!userDoc) throw new HttpError(404, 'User not found');
  const user = mapMongoUser(userDoc);

  const [myRobotDocs, publishedDocs, challengeDocs, activityDocs] = await Promise.all([
    ctx.db.collection('robots').find({ ownerId: ctx.userId }).sort({ updatedAt: -1 }).toArray(),
    ctx.db.collection('robots').find({ isPublished: true }).sort({ likes: -1 }).limit(4).toArray(),
    ctx.db.collection('challengeresults').find({ userId: ctx.userId, completed: true }).toArray(),
    ctx.db.collection('activities').find({ userId: ctx.userId }).sort({ createdAt: -1 }).limit(8).toArray(),
  ]);

  const completedIds = new Set(challengeDocs.map((r) => String(r.challengeId)));
  const dailyChallenges = CHALLENGES.slice(0, 3).map((ch) => ({
    id: ch.id,
    title: ch.title,
    difficulty: ch.difficulty,
    xpReward: ch.xpReward,
    completed: completedIds.has(ch.id),
  }));

  const unlockedAchievementDetails = ACHIEVEMENTS.filter((a) => user.achievements.includes(a.id));

  return jsonResponse({
    user: sanitizeUser(user),
    levelProgress: computeLevelFromXp(user.xp),
    robots: myRobotDocs.slice(0, 6).map(mapMongoRobot),
    totalRobotsCount: myRobotDocs.length,
    dailyChallenges,
    recentAchievements: unlockedAchievementDetails.slice(-4).reverse(),
    recentActivity: activityDocs.map((d) => ({
      id: String(d._id),
      type: d.type,
      title: d.title,
      subtitle: d.subtitle,
      xp: d.xp,
      createdAt: new Date(d.createdAt).toISOString(),
    })),
    trendingRobots: publishedDocs.map(mapMongoRobot),
  });
}

export async function handleListChallenges(ctx: ApiContext): Promise<Response> {
  const userResults = ctx.userId
    ? await ctx.db.collection('challengeresults').find({ userId: ctx.userId }).toArray()
    : [];
  const completedMap = new Map<string, { bestTime: number; bestEfficiency: number; attempts: number }>();

  for (const r of userResults) {
    const prev = completedMap.get(r.challengeId);
    if (!prev) {
      completedMap.set(r.challengeId, {
        bestTime: r.completed ? r.timeSec : Infinity,
        bestEfficiency: r.completed ? r.efficiencyScore : 0,
        attempts: 1,
      });
    } else {
      prev.attempts += 1;
      if (r.completed) {
        prev.bestTime = Math.min(prev.bestTime, r.timeSec);
        prev.bestEfficiency = Math.max(prev.bestEfficiency, r.efficiencyScore);
      }
    }
  }

  const challenges = CHALLENGES.map((ch) => {
    const stats = completedMap.get(ch.id);
    return {
      ...ch,
      userStatus: stats
        ? {
            completed: stats.bestTime < Infinity,
            bestTime: stats.bestTime < Infinity ? stats.bestTime : null,
            bestEfficiency: stats.bestEfficiency,
            attempts: stats.attempts,
          }
        : { completed: false, bestTime: null, bestEfficiency: 0, attempts: 0 },
    };
  });

  return jsonResponse({ challenges });
}

export async function handleListMyChallengeResults(ctx: ApiContext): Promise<Response> {
  if (!ctx.userId) throw new HttpError(401, 'Unauthorized');
  const docs = await ctx.db
    .collection('challengeresults')
    .find({ userId: ctx.userId })
    .sort({ createdAt: -1 })
    .toArray();
  return jsonResponse({
    results: docs.map((d) => ({ ...d, id: String(d._id), createdAt: new Date(d.createdAt).toISOString() })),
  });
}

export async function handleSubmitChallenge(ctx: ApiContext): Promise<Response> {
  if (!ctx.userId) throw new HttpError(401, 'Unauthorized');
  const userOid = toObjectId(ctx.userId);
  if (!userOid) throw new HttpError(401, 'Unauthorized');

  const userDoc = await ctx.db.collection('users').findOne({ _id: userOid });
  if (!userDoc) throw new HttpError(404, 'User not found');
  const user = mapMongoUser(userDoc);

  const body = await readJsonBody(ctx.request);
  const parsed = submitChallengeSchema.parse(body);
  const challenge = CHALLENGE_MAP[parsed.challengeId];
  if (!challenge) throw new HttpError(404, 'Challenge not found');

  const robotOid = toObjectId(parsed.robotId);
  const robotDoc = robotOid ? await ctx.db.collection('robots').findOne({ _id: robotOid }) : null;
  if (!robotDoc) throw new HttpError(404, 'Robot not found');
  if (!robotDoc.isPublished && String(robotDoc.ownerId) !== ctx.userId) {
    throw new HttpError(403, 'Access denied to private robot design');
  }

  const cappedTimeSec = Math.min(MAX_CHALLENGE_DURATION_SEC, Math.max(0, parsed.timeSec));
  const simMinutesDelta = Math.min(MAX_SIMULATION_MINUTES_PER_SUBMISSION, Math.max(0.2, cappedTimeSec / 60));

  const suggestions: string[] = [];
  if (parsed.collisions > 2) suggestions.push('High collision count detected. Add an Ultrasonic sensor or increase turn angles.');
  if (parsed.batteryUsedPct > 55) suggestions.push('Battery drain is elevated. Mount a LiPo 6S Power Pack or lower motor speed slightly.');
  if (!parsed.completed) suggestions.push(challenge.recommendedProgramHint);
  else if (parsed.efficiencyScore >= 85) suggestions.push('Outstanding precision and energy efficiency.');
  else suggestions.push('Challenge cleared! Tuning turn timings and weight can push efficiency above 85.');

  const prevCleared = await ctx.db
    .collection('challengeresults')
    .countDocuments({ userId: ctx.userId, challengeId: challenge.id, completed: true }, { limit: 1 });
  const rawXp = parsed.completed
    ? Math.round((prevCleared > 0 ? challenge.xpReward * 0.35 : challenge.xpReward) + parsed.efficiencyScore * 0.4)
    : 15;
  const xpEarned = Math.min(MAX_CHALLENGE_XP, Math.max(0, rawXp));

  const now = new Date();
  const recordDoc = {
    userId: user.id,
    username: user.username,
    robotId: String(robotDoc._id),
    robotName: String(robotDoc.name),
    challengeId: challenge.id,
    completed: parsed.completed,
    timeSec: cappedTimeSec,
    distancePx: parsed.distancePx,
    collisions: parsed.collisions,
    batteryUsedPct: parsed.batteryUsedPct,
    efficiencyScore: parsed.efficiencyScore,
    xpEarned,
    suggestions,
    createdAt: now,
    updatedAt: now,
  };
  const res = await ctx.db.collection('challengeresults').insertOne(recordDoc);

  if (parsed.completed) {
    await ctx.db.collection('activities').insertOne({
      userId: user.id,
      type: 'challenge_completed',
      title: `Cleared ${challenge.title}`,
      subtitle: `${cappedTimeSec.toFixed(1)}s • Efficiency ${parsed.efficiencyScore}/100`,
      xp: xpEarned,
      createdAt: now,
      updatedAt: now,
    });
  }

  const gamification = await awardXpAndCheckProgress(ctx.db, user.id, xpEarned, {
    challengeCompleted: parsed.completed,
    efficiencyScore: parsed.completed ? parsed.efficiencyScore : undefined,
    simulationMinutesDelta: simMinutesDelta,
  });

  return jsonResponse(
    {
      result: { ...recordDoc, id: String(res.insertedId), createdAt: now.toISOString() },
      gamification,
    },
    201
  );
}

export async function handleListBattles(ctx: ApiContext): Promise<Response> {
  if (!ctx.userId) throw new HttpError(401, 'Unauthorized');
  const docs = await ctx.db
    .collection('battles')
    .find({ playerUserId: ctx.userId })
    .sort({ createdAt: -1 })
    .limit(30)
    .toArray();
  return jsonResponse({
    battles: docs.map((d) => ({ ...d, id: String(d._id), createdAt: new Date(d.createdAt).toISOString() })),
  });
}

export async function handleSubmitBattle(ctx: ApiContext): Promise<Response> {
  if (!ctx.userId) throw new HttpError(401, 'Unauthorized');
  const userOid = toObjectId(ctx.userId);
  if (!userOid) throw new HttpError(401, 'Unauthorized');

  const userDoc = await ctx.db.collection('users').findOne({ _id: userOid });
  if (!userDoc) throw new HttpError(404, 'User not found');
  const user = mapMongoUser(userDoc);

  const body = await readJsonBody(ctx.request);
  const parsed = submitBattleSchema.parse(body);
  if (parsed.isMultiplayer) {
    throw new HttpError(403, 'Ranked multiplayer battle results are recorded by the authoritative multiplayer server');
  }

  const robotOid = toObjectId(parsed.playerRobotId);
  const robotDoc = robotOid ? await ctx.db.collection('robots').findOne({ _id: robotOid }) : null;
  if (!robotDoc) throw new HttpError(404, 'Robot not found');
  if (!robotDoc.isPublished && String(robotDoc.ownerId) !== ctx.userId) {
    throw new HttpError(403, 'Access denied to private robot design');
  }

  const cappedDurationSec = Math.min(MAX_BATTLE_DURATION_SEC, Math.max(0, parsed.durationSec));
  const simMinutesDelta = Math.min(MAX_SIMULATION_MINUTES_PER_SUBMISSION, Math.max(0.3, cappedDurationSec / 60));
  const xpEarned = Math.min(
    MAX_SINGLE_PLAYER_BATTLE_XP,
    parsed.winner === 'player' ? 180 : parsed.winner === 'draw' ? 75 : 35
  );

  const now = new Date();
  const battleDoc = {
    mode: parsed.mode,
    playerUserId: user.id,
    playerUsername: user.username,
    playerRobotId: String(robotDoc._id),
    playerRobotName: String(robotDoc.name),
    opponentName: parsed.opponentName,
    isMultiplayer: false,
    roomId: parsed.roomId,
    winner: parsed.winner,
    playerScore: parsed.playerScore,
    opponentScore: parsed.opponentScore,
    playerHealthRemaining: parsed.playerHealthRemaining,
    durationSec: cappedDurationSec,
    xpEarned,
    logs: parsed.logs.slice(0, 100),
    createdAt: now,
    updatedAt: now,
  };
  const res = await ctx.db.collection('battles').insertOne(battleDoc);

  if (parsed.winner === 'player') {
    await ctx.db.collection('activities').insertOne({
      userId: user.id,
      type: 'battle_won',
      title: `Victory vs ${parsed.opponentName}`,
      subtitle: `Mode: ${parsed.mode.replace('_', ' ')} • Score ${parsed.playerScore}`,
      xp: xpEarned,
      createdAt: now,
      updatedAt: now,
    });
  }

  const gamification = await awardXpAndCheckProgress(ctx.db, user.id, xpEarned, {
    battleWon: parsed.winner === 'player',
    simulationMinutesDelta: simMinutesDelta,
  });

  return jsonResponse(
    {
      battle: { ...battleDoc, id: String(res.insertedId), createdAt: now.toISOString() },
      gamification,
    },
    201
  );
}

export async function handleLeaderboards(ctx: ApiContext): Promise<Response> {
  await ensureStarterSeed(ctx.db, ctx.env);
  const usersCol = ctx.db.collection('users');
  const [globalDocs, challengeUserDocs, battleUserDocs, challengeDocs] = await Promise.all([
    usersCol.find().sort({ xp: -1 }).limit(25).toArray(),
    usersCol.find().sort({ 'stats.challengesCompleted': -1, xp: -1 }).limit(25).toArray(),
    usersCol.find().sort({ elo: -1, 'stats.battleVictories': -1, xp: -1 }).limit(25).toArray(),
    ctx.db.collection('challengeresults').find({ completed: true }).sort({ efficiencyScore: -1 }).limit(200).toArray(),
  ]);

  const global = globalDocs.map((d, i) => {
    const u = sanitizeUser(mapMongoUser(d));
    return {
      position: i + 1,
      userId: u.id,
      username: u.username,
      avatarColor: u.avatarColor,
      avatarIcon: u.avatarIcon || 'initials',
      level: u.level,
      rank: u.rank,
      xp: u.xp,
      challengesCompleted: u.stats.challengesCompleted,
      battleVictories: u.stats.battleVictories,
      bestEfficiency: u.stats.bestEfficiency,
    };
  });

  const challenge = challengeUserDocs.map((d, i) => {
    const u = sanitizeUser(mapMongoUser(d));
    return {
      position: i + 1,
      userId: u.id,
      username: u.username,
      avatarColor: u.avatarColor,
      avatarIcon: u.avatarIcon || 'initials',
      level: u.level,
      rank: u.rank,
      challengesCompleted: u.stats.challengesCompleted,
      xp: u.xp,
    };
  });

  const battle = battleUserDocs.map((d, i) => {
    const u = sanitizeUser(mapMongoUser(d));
    return {
      position: i + 1,
      userId: u.id,
      username: u.username,
      avatarColor: u.avatarColor,
      avatarIcon: u.avatarIcon || 'initials',
      level: u.level,
      rank: u.rank,
      elo: u.elo ?? 1000,
      battleVictories: u.stats.battleVictories,
      xp: u.xp,
    };
  });

  const bestEff = new Map<string, { username: string; robotName: string; score: number; timeSec: number }>();
  for (const r of challengeDocs) {
    const cur = bestEff.get(r.userId);
    if (!cur || r.efficiencyScore > cur.score) {
      bestEff.set(r.userId, {
        username: r.username || 'Engineer',
        robotName: r.robotName || 'Robot',
        score: r.efficiencyScore,
        timeSec: r.timeSec,
      });
    }
  }

  const efficiency = Array.from(bestEff.entries())
    .map(([userId, val]) => ({ userId, ...val }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 25)
    .map((entry, i) => ({ position: i + 1, ...entry }));

  return jsonResponse({ global, challenge, battle, efficiency });
}

const AI_QUOTA_PER_HOUR = 30;

async function enforcePerUserAiQuota(ctx: ApiContext): Promise<void> {
  if (!ctx.userId) return;
  const now = new Date();
  const windowId = now.toISOString().slice(0, 13); // YYYY-MM-DDTHH
  const key = `${ctx.userId}:${windowId}`;
  const expiresAt = new Date(now.getTime() + 2 * 60 * 60 * 1000);
  const res = await ctx.db.collection('ai_usage').findOneAndUpdate(
    { _id: key as unknown as any },
    {
      $inc: { count: 1 },
      $setOnInsert: { userId: ctx.userId, windowId, expiresAt },
    },
    { upsert: true, returnDocument: 'after' }
  );
  const count = Number((res as { count?: number } | null)?.count ?? 1);
  if (count > AI_QUOTA_PER_HOUR) {
    throw new HttpError(429, `AI rate limit reached (${AI_QUOTA_PER_HOUR} requests/hour). Please try again shortly.`);
  }
}

export async function handleAssistant(ctx: ApiContext): Promise<Response> {
  if (!ctx.userId) throw new HttpError(401, 'Unauthorized');
  await enforcePerUserAiQuota(ctx);
  const body = await readJsonBody(ctx.request);
  const parsed = assistantRequestSchema.parse(body);

  const robot = await loadAccessibleRobot(ctx, parsed.robotId);
  const advice = await generateAssistantAdvice(parsed.prompt, robot, ctx.env.GEMINI_API_KEY, ctx.env.GEMINI_MODELS);
  return jsonResponse(advice);
}

export async function handleStudioNlToBlocks(ctx: ApiContext): Promise<Response> {
  if (!ctx.userId) throw new HttpError(401, 'Unauthorized');
  await enforcePerUserAiQuota(ctx);
  const body = await readJsonBody(ctx.request);
  const parsed = studioNlToBlocksRequestSchema.parse(body);

  const robot = await loadAccessibleRobot(ctx, parsed.robotId);
  const result = await synthesizeStudioStrategy(parsed.prompt, robot, ctx.env.GEMINI_API_KEY, ctx.env.GEMINI_MODELS);
  return jsonResponse(result);
}

export async function handleStudioAnalyze(ctx: ApiContext): Promise<Response> {
  if (!ctx.userId) throw new HttpError(401, 'Unauthorized');
  await enforcePerUserAiQuota(ctx);
  const body = await readJsonBody(ctx.request);
  const parsed = studioAnalyzeRequestSchema.parse(body);

  const robot = await loadAccessibleRobot(ctx, parsed.robotId);
  const result = await analyzeStudioProgram(
    parsed.code,
    parsed.warnings,
    robot,
    ctx.env.GEMINI_API_KEY,
    ctx.env.GEMINI_MODELS
  );
  return jsonResponse(result);
}

export async function handleBattleAnalyze(ctx: ApiContext): Promise<Response> {
  if (!ctx.userId) throw new HttpError(401, 'Unauthorized');
  await enforcePerUserAiQuota(ctx);
  const body = await readJsonBody(ctx.request);
  const parsed = battleAnalyzeRequestSchema.parse(body);

  const robot = await loadAccessibleRobot(ctx, parsed.robotId);
  const result = await analyzeBattleOutcome(
    {
      winner: parsed.winner,
      mode: parsed.mode,
      environment: parsed.environment,
      playerScore: parsed.playerScore,
      opponentScore: parsed.opponentScore,
      opponentName: parsed.opponentName,
      telemetry: parsed.telemetry,
      robot,
    },
    ctx.env.GEMINI_API_KEY,
    ctx.env.GEMINI_MODELS
  );
  return jsonResponse(result);
}

function normalizeStoryProgress(raw?: Partial<StoryProgress>): StoryProgress {
  const completed = Array.isArray(raw?.completedLevels)
    ? Array.from(new Set(raw!.completedLevels.filter((n) => Number.isInteger(n) && n >= 1 && n <= MAX_STORY_LEVEL))).sort(
        (a, b) => a - b
      )
    : [];
  const highest = Math.min(
    MAX_STORY_LEVEL,
    Math.max(
      1,
      Number(raw?.highestUnlockedLevel) || 1,
      completed.length ? Math.min(MAX_STORY_LEVEL, Math.max(...completed) + 1) : 1
    )
  );
  return {
    highestUnlockedLevel: highest,
    completedLevels: completed,
    bestScores: raw?.bestScores && typeof raw.bestScores === 'object' ? { ...raw.bestScores } : {},
    stars: raw?.stars && typeof raw.stars === 'object' ? { ...raw.stars } : {},
    bossDefeated: Boolean(raw?.bossDefeated || completed.includes(MAX_STORY_LEVEL)),
  };
}

export async function handleGetStory(ctx: ApiContext): Promise<Response> {
  if (!ctx.userId) throw new HttpError(401, 'Unauthorized');
  const oid = toObjectId(ctx.userId);
  if (!oid) throw new HttpError(401, 'Unauthorized');
  const userDoc = await ctx.db.collection('users').findOne({ _id: oid });
  if (!userDoc) throw new HttpError(404, 'User not found');
  const user = mapMongoUser(userDoc);

  const isAdmin = isAdminEmail(user.email);
  const progress = normalizeStoryProgress(user.storyProgress);
  if (isAdmin) {
    progress.highestUnlockedLevel = MAX_STORY_LEVEL;
  }
  return jsonResponse({ progress, levels: STORY_LEVELS, isAdmin });
}

export async function handleSubmitStory(ctx: ApiContext): Promise<Response> {
  if (!ctx.userId) throw new HttpError(401, 'Unauthorized');
  const oid = toObjectId(ctx.userId);
  if (!oid) throw new HttpError(401, 'Unauthorized');
  const userDoc = await ctx.db.collection('users').findOne({ _id: oid });
  if (!userDoc) throw new HttpError(404, 'User not found');
  const user = mapMongoUser(userDoc);

  const body = await readJsonBody(ctx.request);
  const parsed = submitStoryResultSchema.parse(body);
  const levelDef = STORY_LEVEL_MAP[parsed.level];
  if (!levelDef) throw new HttpError(404, 'Story level not found');

  const isAdmin = isAdminEmail(user.email);
  const currentProgress = normalizeStoryProgress(user.storyProgress);
  if (!isAdmin && parsed.level > currentProgress.highestUnlockedLevel) {
    throw new HttpError(403, `Level ${parsed.level} is locked. Complete Level ${currentProgress.highestUnlockedLevel} first.`);
  }

  const robot = await loadAccessibleRobot(ctx, parsed.robotId);
  if (!robot) throw new HttpError(404, 'Robot not found');

  const durationSec = Math.min(1200, Math.max(0, Number.isFinite(parsed.durationSec) ? parsed.durationSec : 0));
  const playerScore = Math.min(50000, Math.max(0, Math.round(parsed.playerScore)));
  const opponentScore = Math.min(50000, Math.max(0, Math.round(parsed.opponentScore)));
  const playerHealthRemaining = Math.min(100, Math.max(0, Math.round(parsed.playerHealthRemaining)));

  const alreadyCleared = currentProgress.completedLevels.includes(parsed.level);
  let xpEarned = 0;
  let firstClear = false;
  let nextUnlockedLevel = currentProgress.highestUnlockedLevel;

  const updatedCompleted = new Set(currentProgress.completedLevels);
  const updatedBestScores = { ...currentProgress.bestScores };
  const updatedStars = { ...(currentProgress.stars || {}) };
  let earnedStars = 0;

  if (parsed.winner === 'player') {
    if (!alreadyCleared) {
      firstClear = true;
      xpEarned = levelDef.xpReward;
      updatedCompleted.add(parsed.level);
    } else {
      xpEarned = Math.round(levelDef.xpReward * 0.25);
    }
    if (parsed.level < MAX_STORY_LEVEL) {
      nextUnlockedLevel = Math.max(nextUnlockedLevel, parsed.level + 1);
    }
    earnedStars = 1;
    if (playerHealthRemaining >= 50) earnedStars = 2;
    if (
      (durationSec <= levelDef.timeLimitSec * 0.5 || parsed.controlMode === 'autonomous') &&
      playerHealthRemaining >= 50
    ) {
      earnedStars = 3;
    } else if (durationSec <= levelDef.timeLimitSec * 0.5 || parsed.controlMode === 'autonomous') {
      earnedStars = Math.max(earnedStars, 2);
    }
    const key = String(parsed.level);
    updatedBestScores[key] = Math.max(updatedBestScores[key] ?? 0, playerScore);
    updatedStars[key] = Math.max(updatedStars[key] ?? 0, earnedStars);
  } else if (parsed.winner === 'draw') {
    xpEarned = 60;
  } else {
    xpEarned = 30;
  }

  const updatedProgress: StoryProgress = {
    highestUnlockedLevel: Math.min(MAX_STORY_LEVEL, nextUnlockedLevel),
    completedLevels: Array.from(updatedCompleted).sort((a, b) => a - b),
    bestScores: updatedBestScores,
    stars: updatedStars,
    bossDefeated: currentProgress.bossDefeated || updatedCompleted.has(MAX_STORY_LEVEL),
  };

  const now = new Date();
  await ctx.db.collection('users').updateOne(
    { _id: oid },
    { $set: { storyProgress: updatedProgress, updatedAt: now } }
  );

  await ctx.db.collection('battles').insertOne({
    mode: levelDef.mode,
    playerUserId: user.id,
    playerUsername: user.username,
    playerRobotId: robot.id,
    playerRobotName: robot.name,
    opponentName: `LVL ${levelDef.level}: ${levelDef.opponent.name}`,
    isMultiplayer: false,
    winner: parsed.winner,
    playerScore,
    opponentScore,
    playerHealthRemaining,
    durationSec,
    xpEarned,
    logs: parsed.logs,
    createdAt: now,
    updatedAt: now,
  });

  if (parsed.winner === 'player') {
    await ctx.db.collection('activities').insertOne({
      userId: user.id,
      type: 'battle_won',
      title: levelDef.isFinalBoss
        ? `FINAL BOSS DEFEATED: ${levelDef.title}`
        : `Story Level ${levelDef.level} Cleared`,
      subtitle: `Defeated ${levelDef.opponent.name} • Score ${playerScore}`,
      xp: xpEarned,
      createdAt: now,
      updatedAt: now,
    });
  }

  const gamification = await awardXpAndCheckProgress(ctx.db, user.id, xpEarned, {
    battleWon: parsed.winner === 'player',
    storyCleared: parsed.winner === 'player' && parsed.level === MAX_STORY_LEVEL,
    simulationMinutesDelta: Math.min(20, Math.max(0.3, durationSec / 60)),
  });

  return jsonResponse(
    {
      progress: updatedProgress,
      xpEarned,
      earnedStars,
      firstClear,
      isFinalBossClear: parsed.winner === 'player' && parsed.level === MAX_STORY_LEVEL,
      gamification: {
        ...gamification,
        user: gamification.user ? { ...gamification.user, storyProgress: updatedProgress } : null,
      },
    },
    201
  );
}
