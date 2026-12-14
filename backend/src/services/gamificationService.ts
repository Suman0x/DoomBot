import {
  ACHIEVEMENTS,
  COMPONENT_CATALOG,
  computeLevelFromXp,
  UserProfile,
} from '@doombot/shared';
import { dataStore } from './dataStore';

export async function awardXpAndCheckProgress(
  userId: string,
  xpDelta: number,
  context?: {
    robotCreated?: boolean;
    programCompiled?: boolean;
    challengeCompleted?: boolean;
    efficiencyScore?: number;
    battleWon?: boolean;
    robotPublished?: boolean;
    simulationMinutesDelta?: number;
  }
): Promise<{
  user: UserProfile | null;
  newlyUnlockedAchievements: string[];
  leveledUp: boolean;
}> {
  const existing = await dataStore.findUserById(userId);
  if (!existing) return { user: null, newlyUnlockedAchievements: [], leveledUp: false };

  let totalXp = existing.xp + Math.max(0, Math.round(xpDelta));
  const newAchievements = [...existing.achievements];
  const newlyUnlockedAchievements: string[] = [];

  const pendingActivities: Parameters<typeof dataStore.addActivity>[1][] = [];
  const grant = (achId: string) => {
    if (!newAchievements.includes(achId)) {
      const def = ACHIEVEMENTS.find((a) => a.id === achId);
      if (def) {
        newAchievements.push(achId);
        newlyUnlockedAchievements.push(achId);
        totalXp += def.xpBonus;
        pendingActivities.push({
          type: 'achievement_unlocked',
          title: `Achievement: ${def.title}`,
          subtitle: def.description,
          xp: def.xpBonus,
        });
      }
    }
  };

  const stats = { ...existing.stats };
  if (context?.simulationMinutesDelta) {
    stats.simulationMinutes = Math.round((stats.simulationMinutes + context.simulationMinutesDelta) * 10) / 10;
  }
  if (context?.efficiencyScore && context.efficiencyScore > stats.bestEfficiency) {
    stats.bestEfficiency = Math.round(context.efficiencyScore);
  }

  if (context?.robotCreated) {
    stats.totalRobots += 1;
    grant('ach_first_robot');
  }
  if (context?.programCompiled) {
    grant('ach_first_program');
  }
  if (context?.challengeCompleted) {
    const allResults = await dataStore.listChallengeResultsByUser(userId);
    const uniqueCompleted = new Set(allResults.filter((r) => r.completed).map((r) => r.challengeId));
    stats.challengesCompleted = uniqueCompleted.size;
    grant('ach_first_challenge');
    if (uniqueCompleted.size >= 3) grant('ach_three_challenges');
    if ((context.efficiencyScore || 0) >= 85) grant('ach_efficiency_master');
  }
  if (context?.battleWon) {
    stats.battleVictories += 1;
    grant('ach_first_victory');
  }
  if (context?.robotPublished) {
    grant('ach_published_bot');
  }

  const levelInfo = computeLevelFromXp(totalXp);
  const leveledUp = levelInfo.level > existing.level;

  const unlockedSet = new Set(existing.unlockedComponents);
  for (const comp of COMPONENT_CATALOG) {
    if (comp.unlockLevel <= levelInfo.level) {
      unlockedSet.add(comp.id);
    }
  }

  const updated = await dataStore.updateUser(userId, {
    xp: totalXp,
    level: levelInfo.level,
    rank: levelInfo.rank,
    achievements: newAchievements,
    unlockedComponents: Array.from(unlockedSet),
    stats,
  });

  for (const act of pendingActivities) {
    await dataStore.addActivity(userId, act);
  }

  return { user: updated, newlyUnlockedAchievements, leveledUp };
}
