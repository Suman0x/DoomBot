import {
  ACHIEVEMENTS,
  CHALLENGE_MAP,
  CHALLENGES,
  computeLevelFromXp,
  submitBattleSchema,
  submitChallengeSchema,
} from '@doombot/shared';
import type { ApiContext } from '../types';
import { generateAssistantAdvice, synthesizeStudioStrategy } from '../ai';
import { awardXpAndCheckProgress } from '../gamification';
import { HttpError, jsonResponse, readJsonBody } from '../http';
import { ensureStarterSeed, mapMongoRobot, mapMongoUser, sanitizeUser, toObjectId } from '../mongo';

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

  const suggestions: string[] = [];
  if (parsed.collisions > 2) suggestions.push('High collision count detected. Add an Ultrasonic sensor or increase turn angles.');
  if (parsed.batteryUsedPct > 55) suggestions.push('Battery drain is elevated. Mount a LiPo 6S Power Pack or lower motor speed slightly.');
  if (!parsed.completed) suggestions.push(challenge.recommendedProgramHint);
  else if (parsed.efficiencyScore >= 85) suggestions.push('Outstanding precision and energy efficiency.');
  else suggestions.push('Challenge cleared! Tuning turn timings and weight can push efficiency above 85.');

  const prevCleared = await ctx.db
    .collection('challengeresults')
    .countDocuments({ userId: ctx.userId, challengeId: challenge.id, completed: true }, { limit: 1 });
  const xpEarned = parsed.completed
    ? Math.round((prevCleared > 0 ? challenge.xpReward * 0.35 : challenge.xpReward) + parsed.efficiencyScore * 0.4)
    : 15;

  const now = new Date();
  const recordDoc = {
    userId: user.id,
    username: user.username,
    robotId: String(robotDoc._id),
    robotName: String(robotDoc.name),
    challengeId: challenge.id,
    completed: parsed.completed,
    timeSec: parsed.timeSec,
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
      subtitle: `${parsed.timeSec.toFixed(1)}s • Efficiency ${parsed.efficiencyScore}/100`,
      xp: xpEarned,
      createdAt: now,
      updatedAt: now,
    });
  }

  const gamification = await awardXpAndCheckProgress(ctx.db, user.id, xpEarned, {
    challengeCompleted: parsed.completed,
    efficiencyScore: parsed.completed ? parsed.efficiencyScore : undefined,
    simulationMinutesDelta: Math.max(0.2, parsed.timeSec / 60),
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

  const robotOid = toObjectId(parsed.playerRobotId);
  const robotDoc = robotOid ? await ctx.db.collection('robots').findOne({ _id: robotOid }) : null;
  if (!robotDoc) throw new HttpError(404, 'Robot not found');

  const xpEarned =
    parsed.winner === 'player' ? (parsed.isMultiplayer ? 260 : 180) : parsed.winner === 'draw' ? 75 : 35;

  const now = new Date();
  const battleDoc = {
    mode: parsed.mode,
    playerUserId: user.id,
    playerUsername: user.username,
    playerRobotId: String(robotDoc._id),
    playerRobotName: String(robotDoc.name),
    opponentName: parsed.opponentName,
    isMultiplayer: parsed.isMultiplayer,
    roomId: parsed.roomId,
    winner: parsed.winner,
    playerScore: parsed.playerScore,
    opponentScore: parsed.opponentScore,
    playerHealthRemaining: parsed.playerHealthRemaining,
    durationSec: parsed.durationSec,
    xpEarned,
    logs: parsed.logs,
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
    simulationMinutesDelta: Math.max(0.3, parsed.durationSec / 60),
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
  await ensureStarterSeed(ctx.db);
  const [userDocs, challengeDocs] = await Promise.all([
    ctx.db.collection('users').find().sort({ xp: -1 }).limit(100).toArray(),
    ctx.db.collection('challengeresults').find({ completed: true }).sort({ efficiencyScore: -1 }).limit(200).toArray(),
  ]);

  const users = userDocs.map((d) => sanitizeUser(mapMongoUser(d)));
  const global = [...users]
    .sort((a, b) => b.xp - a.xp)
    .slice(0, 25)
    .map((u, i) => ({
      position: i + 1,
      userId: u.id,
      username: u.username,
      avatarColor: u.avatarColor,
      level: u.level,
      rank: u.rank,
      xp: u.xp,
      challengesCompleted: u.stats.challengesCompleted,
      battleVictories: u.stats.battleVictories,
      bestEfficiency: u.stats.bestEfficiency,
    }));

  const challenge = [...users]
    .sort((a, b) => b.stats.challengesCompleted - a.stats.challengesCompleted || b.xp - a.xp)
    .slice(0, 25)
    .map((u, i) => ({
      position: i + 1,
      userId: u.id,
      username: u.username,
      avatarColor: u.avatarColor,
      level: u.level,
      rank: u.rank,
      challengesCompleted: u.stats.challengesCompleted,
      xp: u.xp,
    }));

  const battle = [...users]
    .sort((a, b) => (b.elo ?? 1000) - (a.elo ?? 1000) || b.stats.battleVictories - a.stats.battleVictories || b.xp - a.xp)
    .slice(0, 25)
    .map((u, i) => ({
      position: i + 1,
      userId: u.id,
      username: u.username,
      avatarColor: u.avatarColor,
      level: u.level,
      rank: u.rank,
      elo: u.elo ?? 1000,
      battleVictories: u.stats.battleVictories,
      xp: u.xp,
    }));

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

export async function handleAssistant(ctx: ApiContext): Promise<Response> {
  if (!ctx.userId) throw new HttpError(401, 'Unauthorized');
  const body = await readJsonBody(ctx.request);
  const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
  if (!prompt) throw new HttpError(400, 'Prompt is required');

  const robotOid = typeof body.robotId === 'string' ? toObjectId(body.robotId) : null;
  const robotDoc = robotOid ? await ctx.db.collection('robots').findOne({ _id: robotOid }) : null;
  const robot = robotDoc ? mapMongoRobot(robotDoc) : null;
  const advice = await generateAssistantAdvice(prompt, robot, ctx.env.GEMINI_API_KEY);
  return jsonResponse(advice);
}

export async function handleStudioNlToBlocks(ctx: ApiContext): Promise<Response> {
  if (!ctx.userId) throw new HttpError(401, 'Unauthorized');
  const body = await readJsonBody(ctx.request);
  const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
  if (!prompt) throw new HttpError(400, 'Prompt is required');

  const robotOid = typeof body.robotId === 'string' ? toObjectId(body.robotId) : null;
  const robotDoc = robotOid ? await ctx.db.collection('robots').findOne({ _id: robotOid }) : null;
  const robot = robotDoc ? mapMongoRobot(robotDoc) : null;
  const result = await synthesizeStudioStrategy(prompt, robot, ctx.env.GEMINI_API_KEY);
  return jsonResponse(result);
}
