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

    const xpEarned =
      parsed.winner === 'player' ? (parsed.isMultiplayer ? 260 : 180) : parsed.winner === 'draw' ? 75 : 35;

    const battle = await dataStore.saveBattle({
      mode: parsed.mode,
      playerUserId: user.id,
      playerUsername: user.username,
      playerRobotId: robot.id,
      playerRobotName: robot.name,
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
    });

    if (parsed.winner === 'player') {
      await dataStore.addActivity(user.id, {
        type: 'battle_won',
        title: `Victory vs ${parsed.opponentName}`,
        subtitle: `Mode: ${parsed.mode.replace('_', ' ')} • Score ${parsed.playerScore}`,
        xp: xpEarned,
      });
    }

    const gamification = await awardXpAndCheckProgress(user.id, xpEarned, {
      battleWon: parsed.winner === 'player',
      simulationMinutesDelta: Math.max(0.3, parsed.durationSec / 60),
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
