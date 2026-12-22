import { Response, NextFunction } from 'express';
import { submitBattleSchema } from '@doombot/shared';
import { AuthRequest } from '../middleware/authMiddleware';
import { dataStore } from '../services/dataStore';
import { awardXpAndCheckProgress } from '../services/gamificationService';

export async function submitBattleResult(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    if (!req.userId) return res.status(401).json({ message: 'Unauthorized' });
    const user = await dataStore.findUserById(req.userId);
    if (!user) return res.status(404).json({ message: 'User not found' });

    const parsed = submitBattleSchema.parse(req.body);
    const robot = await dataStore.findRobotById(parsed.playerRobotId);
    if (!robot) return res.status(404).json({ message: 'Robot not found' });
    if (!robot.isPublished && robot.ownerId !== req.userId) {
      return res.status(403).json({ message: 'Access denied to private robot design' });
    }

    // Clamp client-submitted telemetry bounds safely
    const durationSec = Math.min(1200, Math.max(0, Number.isFinite(parsed.durationSec) ? parsed.durationSec : 0));
    const playerScore = Math.min(50000, Math.max(0, Number.isFinite(parsed.playerScore) ? Math.round(parsed.playerScore) : 0));
    const opponentScore = Math.min(50000, Math.max(0, Number.isFinite(parsed.opponentScore) ? Math.round(parsed.opponentScore) : 0));
    const playerHealthRemaining = Math.min(
      1000,
      Math.max(0, Number.isFinite(parsed.playerHealthRemaining) ? Math.round(parsed.playerHealthRemaining) : 0)
    );

    // Authoritative multiplayer battles award ranked XP/Elo server-side via Socket.IO.
    // REST submissions are always treated as non-ranked practice/single-player battles.
    const recentBattles = await dataStore.listBattlesByUser(req.userId);
    const dayAgoMs = Date.now() - 24 * 60 * 60 * 1000;
    const spBattlesToday = recentBattles.filter((b) => !b.isMultiplayer && Date.parse(b.createdAt) >= dayAgoMs).length;
    const baseXp = parsed.winner === 'player' ? 160 : parsed.winner === 'draw' ? 75 : 35;
    const xpEarned = spBattlesToday >= 25 ? 0 : baseXp;

    const battle = await dataStore.saveBattle({
      mode: parsed.mode,
      playerUserId: user.id,
      playerUsername: user.username,
      playerRobotId: robot.id,
      playerRobotName: robot.name,
      opponentName: parsed.opponentName,
      isMultiplayer: false,
      roomId: parsed.roomId,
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
        title: `Victory vs ${parsed.opponentName}`,
        subtitle: `Mode: ${parsed.mode.replace('_', ' ')} • Score ${playerScore}`,
        xp: xpEarned,
      });
    }

    const gamification = await awardXpAndCheckProgress(user.id, xpEarned, {
      battleWon: parsed.winner === 'player' && xpEarned > 0,
      simulationMinutesDelta: Math.min(20, Math.max(0.3, durationSec / 60)),
    });

    res.status(201).json({ battle, gamification });
  } catch (err) {
    next(err);
  }
}

export async function listMyBattles(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    if (!req.userId) return res.status(401).json({ message: 'Unauthorized' });
    const battles = await dataStore.listBattlesByUser(req.userId);
    res.json({ battles });
  } catch (err) {
    next(err);
  }
}
