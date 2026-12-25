import { Request, Response, NextFunction } from 'express';
import { dataStore } from '../services/dataStore';

export async function getLeaderboards(_req: Request, res: Response, next: NextFunction) {
  try {
    const [globalUsers, challengeUsers, battleUsers, efficiencyRows] = await Promise.all([
      dataStore.listTopUsersByXp(25),
      dataStore.listTopUsersByChallenges(25),
      dataStore.listTopUsersByElo(25),
      dataStore.listTopEfficiencyResults(25),
    ]);

    const global = globalUsers.map((u, i) => ({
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
    }));

    const challengeBoard = challengeUsers.map((u, i) => ({
      position: i + 1,
      userId: u.id,
      username: u.username,
      avatarColor: u.avatarColor,
      avatarIcon: u.avatarIcon || 'initials',
      level: u.level,
      rank: u.rank,
      challengesCompleted: u.stats.challengesCompleted,
      xp: u.xp,
    }));

    const battleBoard = battleUsers.map((u, i) => ({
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
    }));

    const efficiencyBoard = efficiencyRows.map((entry, i) => ({ position: i + 1, ...entry }));

    res.setHeader('Cache-Control', 'public, max-age=30');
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
