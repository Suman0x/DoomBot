import { Response, NextFunction } from 'express';
import { z } from 'zod';
import { ACHIEVEMENTS, CHALLENGES, computeLevelFromXp, RobotDesign } from '@doombot/shared';
import { AuthRequest } from '../middleware/authMiddleware';
import { dataStore } from '../services/dataStore';
import {
  analyzeBattleOutcome,
  analyzeStudioProgram,
  generateAssistantAdvice,
  synthesizeStudioStrategy,
} from '../services/aiAssistantService';

const assistantPromptSchema = z.object({
  prompt: z.string().trim().min(1, 'Prompt is required').max(1200, 'Prompt must be 1200 characters or fewer'),
  robotId: z.string().trim().max(128).optional(),
});

const studioAnalyzeSchema = z.object({
  code: z.string().min(1, 'Code text is required').max(8000, 'Code must be 8000 characters or fewer'),
  warnings: z.array(z.string().max(300)).max(30).optional().default([]),
  robotId: z.string().trim().max(128).optional(),
});

const battleAnalyzeSchema = z.object({
  winner: z.enum(['player', 'opponent', 'draw']).optional().default('draw'),
  mode: z.string().trim().max(40).optional().default('last_standing'),
  environment: z.string().trim().max(40).optional(),
  playerScore: z.number().finite().min(0).max(100000).optional().default(0),
  opponentScore: z.number().finite().min(0).max(100000).optional().default(0),
  opponentName: z.string().trim().max(80).optional().default('Rival'),
  telemetry: z
    .object({
      damageDealt: z.number().finite().min(0).max(100000).optional(),
      damageTaken: z.number().finite().min(0).max(100000).optional(),
      collisions: z.number().finite().min(0).max(10000).optional(),
      abilitiesUsed: z.number().finite().min(0).max(10000).optional(),
      peakSpeed: z.number().finite().min(0).max(10000).optional(),
      energyEfficiency: z.number().finite().min(0).max(100).optional(),
    })
    .strict()
    .optional(),
  robotId: z.string().trim().max(128).optional(),
});

async function resolveAccessibleRobot(
  robotId: string | undefined,
  userId: string | undefined
): Promise<{ robot: RobotDesign | null; denied: boolean }> {
  if (!robotId) return { robot: null, denied: false };
  const robot = await dataStore.findRobotById(robotId);
  if (!robot) return { robot: null, denied: false };
  if (!robot.isPublished && robot.ownerId !== userId) {
    return { robot: null, denied: true };
  }
  return { robot, denied: false };
}

export async function getDashboardSummary(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    if (!req.userId) return res.status(401).json({ message: 'Unauthorized' });
    const user = await dataStore.findUserById(req.userId);
    if (!user) return res.status(404).json({ message: 'User not found' });

    const [robots, published, challengeResults, activities] = await Promise.all([
      dataStore.listRobotsByOwner(req.userId),
      dataStore.listPublishedRobots(),
      dataStore.listChallengeResultsByUser(req.userId),
      dataStore.getActivities(req.userId),
    ]);

    const levelProgress = computeLevelFromXp(user.xp);
    const completedIds = new Set(challengeResults.filter((r) => r.completed).map((r) => r.challengeId));
    const dailyChallenges = CHALLENGES.slice(0, 3).map((ch) => ({
      id: ch.id,
      title: ch.title,
      difficulty: ch.difficulty,
      xpReward: ch.xpReward,
      completed: completedIds.has(ch.id),
    }));

    const unlockedAchievementDetails = ACHIEVEMENTS.filter((a) => user.achievements.includes(a.id));

    res.json({
      user: dataStore.sanitizeUser(user),
      levelProgress,
      robots: robots.slice(0, 6),
      totalRobotsCount: robots.length,
      dailyChallenges,
      recentAchievements: unlockedAchievementDetails.slice(-4).reverse(),
      recentActivity: activities.slice(0, 8),
      trendingRobots: published.slice(0, 4),
    });
  } catch (err) {
    next(err);
  }
}

export async function askAssistant(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const parsed = assistantPromptSchema.parse(req.body);
    const { robot, denied } = await resolveAccessibleRobot(parsed.robotId, req.userId);
    if (denied) return res.status(403).json({ message: 'Access denied to private robot design' });
    const advice = await generateAssistantAdvice(parsed.prompt, robot);
    res.json(advice);
  } catch (err) {
    next(err);
  }
}

export async function synthesizeStudioBlocks(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const parsed = assistantPromptSchema.parse(req.body);
    const { robot, denied } = await resolveAccessibleRobot(parsed.robotId, req.userId);
    if (denied) return res.status(403).json({ message: 'Access denied to private robot design' });
    const result = await synthesizeStudioStrategy(parsed.prompt, robot);
    res.json(result);
  } catch (err) {
    next(err);
  }
}

export async function analyzeStudioCode(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const parsed = studioAnalyzeSchema.parse(req.body);
    const { robot, denied } = await resolveAccessibleRobot(parsed.robotId, req.userId);
    if (denied) return res.status(403).json({ message: 'Access denied to private robot design' });
    const result = await analyzeStudioProgram(parsed.code, parsed.warnings, robot);
    res.json(result);
  } catch (err) {
    next(err);
  }
}

export async function analyzeBattleMatch(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const parsed = battleAnalyzeSchema.parse(req.body);
    const { robot, denied } = await resolveAccessibleRobot(parsed.robotId, req.userId);
    if (denied) return res.status(403).json({ message: 'Access denied to private robot design' });
    const result = await analyzeBattleOutcome({
      winner: parsed.winner,
      mode: parsed.mode,
      environment: parsed.environment,
      playerScore: parsed.playerScore,
      opponentScore: parsed.opponentScore,
      opponentName: parsed.opponentName,
      telemetry: parsed.telemetry,
      robot,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
}
