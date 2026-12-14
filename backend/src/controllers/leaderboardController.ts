import { Request, Response, NextFunction } from 'express';
import { dataStore } from '../services/dataStore';

export async function getLeaderboards(_req: Request, res: Response, next: NextFunction) {
  try {
    const [users, challengeResults] = await Promise.all([
      dataStore.listAllUsers(),
      dataStore.listAllChallengeResults(),
    ]);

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

    const challengeBoard = [...users]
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

    const battleBoard = [...users]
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

    const bestEfficiencyByUser = new Map<string, { username: string; robotName: string; score: number; timeSec: number }>();
    for (const r of challengeResults) {
      if (!r.completed) continue;
      const cur = bestEfficiencyByUser.get(r.userId);
      if (!cur || r.efficiencyScore > cur.score) {
        bestEfficiencyByUser.set(r.userId, {
          username: r.username || 'Engineer',
          robotName: r.robotName || 'Robot',
          score: r.efficiencyScore,
          timeSec: r.timeSec,
        });
      }
    }

    const efficiencyBoard = Array.from(bestEfficiencyByUser.entries())
      .map(([userId, val]) => ({ userId, ...val }))
      .sort((a, b) => b.score - a.score)
      .slice(0, 25)
      .map((entry, i) => ({ position: i + 1, ...entry }));

    res.json({
      global,
      challenge: challengeBoard,
      battle: battleBoard,
      efficiency: efficiencyBoard,
    });
  } catch (err) {
    next(err);
  }
}
