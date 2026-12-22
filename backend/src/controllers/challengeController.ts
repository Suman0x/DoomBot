import { Response, NextFunction } from 'express';
import { CHALLENGE_MAP, CHALLENGES, submitChallengeSchema } from '@doombot/shared';
import { AuthRequest } from '../middleware/authMiddleware';
import { dataStore } from '../services/dataStore';
import { awardXpAndCheckProgress } from '../services/gamificationService';

export async function listChallenges(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const userResults = req.userId ? await dataStore.listChallengeResultsByUser(req.userId) : [];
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

    const enriched = CHALLENGES.map((ch) => {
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

    res.json({ challenges: enriched });
  } catch (err) {
    next(err);
  }
}

export async function submitChallengeResult(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    if (!req.userId) return res.status(401).json({ message: 'Unauthorized' });
    const user = await dataStore.findUserById(req.userId);
    if (!user) return res.status(404).json({ message: 'User not found' });

    const parsed = submitChallengeSchema.parse(req.body);
    const challenge = CHALLENGE_MAP[parsed.challengeId];
    if (!challenge) return res.status(404).json({ message: 'Challenge not found' });

    const robot = await dataStore.findRobotById(parsed.robotId);
    if (!robot) return res.status(404).json({ message: 'Robot not found' });
    if (!robot.isPublished && robot.ownerId !== req.userId) {
      return res.status(403).json({ message: 'Access denied to private robot design' });
    }

    const timeSec = Math.min(600, Math.max(0.5, Number.isFinite(parsed.timeSec) ? parsed.timeSec : 1));
    const distancePx = Math.min(100000, Math.max(0, Number.isFinite(parsed.distancePx) ? parsed.distancePx : 0));
    const collisions = Math.min(1000, Math.max(0, Number.isFinite(parsed.collisions) ? Math.round(parsed.collisions) : 0));
    const batteryUsedPct = Math.min(100, Math.max(0, Number.isFinite(parsed.batteryUsedPct) ? parsed.batteryUsedPct : 0));
    const efficiencyScore = Math.min(100, Math.max(0, Number.isFinite(parsed.efficiencyScore) ? Math.round(parsed.efficiencyScore) : 0));

    const suggestions: string[] = [];
    if (collisions > 2) {
      suggestions.push('High collision count detected. Add an Ultrasonic sensor or increase turn angles.');
    }
    if (batteryUsedPct > 55) {
      suggestions.push('Battery drain is elevated. Mount a LiPo 6S Power Pack or lower motor speed slightly.');
    }
    if (!parsed.completed) {
      suggestions.push(challenge.recommendedProgramHint);
    } else if (efficiencyScore >= 85) {
      suggestions.push('Outstanding precision and energy efficiency.');
    } else {
      suggestions.push('Challenge cleared! Tuning turn timings and weight can push efficiency above 85.');
    }

    const previousResults = await dataStore.listChallengeResultsByUser(req.userId);
    const alreadyCleared = previousResults.some((r) => r.challengeId === challenge.id && r.completed);
    const dayAgoMs = Date.now() - 24 * 60 * 60 * 1000;
    const recentSubmissionsToday = previousResults.filter((r) => Date.parse(r.createdAt) >= dayAgoMs).length;
    const xpCapped = recentSubmissionsToday >= 30;
    const rawXp = parsed.completed
      ? Math.round((alreadyCleared ? challenge.xpReward * 0.35 : challenge.xpReward) + efficiencyScore * 0.4)
      : 15;
    const xpEarned = xpCapped && alreadyCleared ? 0 : rawXp;

    const record = await dataStore.saveChallengeResult({
      userId: user.id,
      username: user.username,
      robotId: robot.id,
      robotName: robot.name,
      challengeId: challenge.id,
      completed: parsed.completed,
      timeSec,
      distancePx,
      collisions,
      batteryUsedPct,
      efficiencyScore,
      xpEarned,
      suggestions,
    });

    if (parsed.completed) {
      await dataStore.addActivity(user.id, {
        type: 'challenge_completed',
        title: `Cleared ${challenge.title}`,
        subtitle: `${timeSec.toFixed(1)}s • Efficiency ${efficiencyScore}/100`,
        xp: xpEarned,
      });
    }

    const gamification = await awardXpAndCheckProgress(user.id, xpEarned, {
      challengeCompleted: parsed.completed,
      efficiencyScore: parsed.completed ? efficiencyScore : undefined,
      simulationMinutesDelta: Math.min(10, Math.max(0.2, timeSec / 60)),
    });

    res.status(201).json({ result: record, gamification });
  } catch (err) {
    next(err);
  }
}

export async function listMyChallengeResults(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    if (!req.userId) return res.status(401).json({ message: 'Unauthorized' });
    const results = await dataStore.listChallengeResultsByUser(req.userId);
    res.json({ results });
  } catch (err) {
    next(err);
  }
}
