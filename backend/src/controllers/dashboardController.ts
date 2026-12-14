import { Response, NextFunction } from 'express';
import { ACHIEVEMENTS, CHALLENGES, computeLevelFromXp } from '@doombot/shared';
import { AuthRequest } from '../middleware/authMiddleware';
import { dataStore } from '../services/dataStore';
import { generateAssistantAdvice, synthesizeStudioStrategy } from '../services/aiAssistantService';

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
    const { prompt, robotId } = req.body as { prompt?: string; robotId?: string };
    if (!prompt || typeof prompt !== 'string' || !prompt.trim()) {
      return res.status(400).json({ message: 'Prompt is required' });
    }
    const robot = robotId ? await dataStore.findRobotById(robotId) : null;
    const advice = await generateAssistantAdvice(prompt.trim(), robot);
    res.json(advice);
  } catch (err) {
    next(err);
  }
}

export async function synthesizeStudioBlocks(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const { prompt, robotId } = req.body as { prompt?: string; robotId?: string };
    if (!prompt || typeof prompt !== 'string' || !prompt.trim()) {
      return res.status(400).json({ message: 'Prompt is required' });
    }
    const robot = robotId ? await dataStore.findRobotById(robotId) : null;
    const result = await synthesizeStudioStrategy(prompt.trim(), robot);
    res.json(result);
  } catch (err) {
    next(err);
  }
}
