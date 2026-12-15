import type { Db } from 'mongodb';
import { ACHIEVEMENTS, COMPONENT_CATALOG, computeLevelFromXp, UserProfile } from '@doombot/shared';
import { mapMongoUser, sanitizeUser, toObjectId } from './mongo';

export interface ProgressContext {
  robotCreated?: boolean;
  programCompiled?: boolean;
  challengeCompleted?: boolean;
  efficiencyScore?: number;
  battleWon?: boolean;
  robotPublished?: boolean;
  simulationMinutesDelta?: number;
}

/**
 * Award XP, unlock level-gated components/achievements, and log activities in MongoDB.
 */
export async function awardXpAndCheckProgress(
  db: Db,
  userId: string,
  xpDelta: number,
  context?: ProgressContext
): Promise<{
  user: UserProfile | null;
  newlyUnlockedAchievements: string[];
  leveledUp: boolean;
}> {
  const oid = toObjectId(userId);
  if (!oid) return { user: null, newlyUnlockedAchievements: [], leveledUp: false };
  const usersCol = db.collection('users');
  const existingDoc = await usersCol.findOne({ _id: oid });
  if (!existingDoc) return { user: null, newlyUnlockedAchievements: [], leveledUp: false };

  const existing = mapMongoUser(existingDoc);
  let totalXp = existing.xp + Math.max(0, Math.round(xpDelta));
  const newAchievements = [...existing.achievements];
  const newlyUnlockedAchievements: string[] = [];
  const pendingActivities: Array<{ type: string; title: string; subtitle: string; xp: number }> = [];

  const grant = (achId: string) => {
    if (newAchievements.includes(achId)) return;
    const def = ACHIEVEMENTS.find((a) => a.id === achId);
    if (!def) return;
    newAchievements.push(achId);
    newlyUnlockedAchievements.push(achId);
    totalXp += def.xpBonus;
    pendingActivities.push({
      type: 'achievement_unlocked',
      title: `Achievement: ${def.title}`,
      subtitle: def.description,
      xp: def.xpBonus,
    });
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
    const results = await db.collection('challengeresults').find({ userId, completed: true }).toArray();
    const uniqueCompleted = new Set(results.map((r) => String(r.challengeId)));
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

  const updatedDoc = await usersCol.findOneAndUpdate(
    { _id: oid },
    {
      $set: {
        xp: totalXp,
        level: levelInfo.level,
        rank: levelInfo.rank,
        achievements: newAchievements,
        unlockedComponents: Array.from(unlockedSet),
        stats,
        updatedAt: new Date(),
      },
    },
    { returnDocument: 'after' }
  );

  if (pendingActivities.length > 0) {
    const now = new Date();
    await db.collection('activities').insertMany(
      pendingActivities.map((act) => ({ userId, ...act, createdAt: now, updatedAt: now }))
    );
  }

  return {
    user: updatedDoc ? sanitizeUser(mapMongoUser(updatedDoc)) : null,
    newlyUnlockedAchievements,
    leveledUp,
  };
}
