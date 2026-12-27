import { Response, NextFunction } from 'express';
import {
  isAdminEmail,
  MAX_STORY_LEVEL,
  STORY_LEVEL_MAP,
  STORY_LEVELS,
  StoryProgress,
  submitStoryResultSchema,
} from '@doombot/shared';
import { AuthRequest } from '../middleware/authMiddleware';
import { dataStore } from '../services/dataStore';
import { awardXpAndCheckProgress } from '../services/gamificationService';

function normalizeStoryProgress(raw?: Partial<StoryProgress>): StoryProgress {
  const completed = Array.isArray(raw?.completedLevels)
    ? Array.from(new Set(raw!.completedLevels.filter((n) => Number.isInteger(n) && n >= 1 && n <= MAX_STORY_LEVEL))).sort(
        (a, b) => a - b
      )
    : [];
  const highest = Math.min(
    MAX_STORY_LEVEL,
    Math.max(1, Number(raw?.highestUnlockedLevel) || 1, completed.length ? Math.min(MAX_STORY_LEVEL, Math.max(...completed) + 1) : 1)
  );
  return {
    highestUnlockedLevel: highest,
    completedLevels: completed,
    bestScores: raw?.bestScores && typeof raw.bestScores === 'object' ? { ...raw.bestScores } : {},
    stars: raw?.stars && typeof raw.stars === 'object' ? { ...raw.stars } : {},
    bossDefeated: Boolean(raw?.bossDefeated || completed.includes(MAX_STORY_LEVEL)),
  };
}

export async function getStoryProgress(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    if (!req.userId) return res.status(401).json({ message: 'Unauthorized' });
    const user = await dataStore.findUserById(req.userId);
    if (!user) return res.status(404).json({ message: 'User not found' });

    const progress = normalizeStoryProgress(user.storyProgress);
    if (isAdminEmail(user.email)) {
      progress.highestUnlockedLevel = MAX_STORY_LEVEL;
    }
    res.json({ progress, levels: STORY_LEVELS, isAdmin: isAdminEmail(user.email) });
  } catch (err) {
    next(err);
  }
}

export async function submitStoryResult(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    if (!req.userId) return res.status(401).json({ message: 'Unauthorized' });
    const user = await dataStore.findUserById(req.userId);
    if (!user) return res.status(404).json({ message: 'User not found' });

    const parsed = submitStoryResultSchema.parse(req.body);
    const levelDef = STORY_LEVEL_MAP[parsed.level];
    if (!levelDef) return res.status(404).json({ message: 'Story level not found' });

    const isAdmin = isAdminEmail(user.email);
    const currentProgress = normalizeStoryProgress(user.storyProgress);
    if (!isAdmin && parsed.level > currentProgress.highestUnlockedLevel) {
      return res.status(403).json({
        message: `Level ${parsed.level} is locked. Complete Level ${currentProgress.highestUnlockedLevel} first.`,
      });
    }

    const robot = await dataStore.findRobotById(parsed.robotId);
    if (!robot) return res.status(404).json({ message: 'Robot not found' });
    if (!robot.isPublished && robot.ownerId !== req.userId) {
      return res.status(403).json({ message: 'Access denied to private robot design' });
    }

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

    await dataStore.updateUser(user.id, { storyProgress: updatedProgress });

    await dataStore.saveBattle({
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
    });

    if (parsed.winner === 'player') {
      await dataStore.addActivity(user.id, {
        type: 'battle_won',
        title: levelDef.isFinalBoss
          ? `FINAL BOSS DEFEATED: ${levelDef.title}`
          : `Story Level ${levelDef.level} Cleared`,
        subtitle: `Defeated ${levelDef.opponent.name} • Score ${playerScore}`,
        xp: xpEarned,
      });
    }

    const gamification = await awardXpAndCheckProgress(user.id, xpEarned, {
      battleWon: parsed.winner === 'player',
      storyCleared: parsed.winner === 'player' && parsed.level === MAX_STORY_LEVEL,
      simulationMinutesDelta: Math.min(20, Math.max(0.3, durationSec / 60)),
    });

    res.status(201).json({
      progress: updatedProgress,
      xpEarned,
      earnedStars,
      firstClear,
      isFinalBossClear: parsed.winner === 'player' && parsed.level === MAX_STORY_LEVEL,
      gamification: {
        ...gamification,
        user: gamification.user ? { ...gamification.user, storyProgress: updatedProgress } : null,
      },
    });
  } catch (err) {
    next(err);
  }
}
