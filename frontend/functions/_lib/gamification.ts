import type { Db } from 'mongodb';
import { ACHIEVEMENTS, COMPONENT_CATALOG, computeLevelFromXp, UserProfile } from '@doombot/shared';
import { mapMongoUser, sanitizeUser, toObjectId } from './mongo';

export interface ProgressContext {
  robotCreated?: boolean;
  programCompiled?: boolean;
  challengeCompleted?: boolean;
  efficiencyScore?: number;
  battleWon?: boolean;
  storyCleared?: boolean;
  robotPublished?: boolean;
  simulationMinutesDelta?: number;
}

/**
 * Award XP, unlock level-gated components/achievements, and log activities in MongoDB
 * using atomic $inc / $max / $addToSet updates.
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
  const now = new Date();

  const incOps: Record<string, number> = {};
  const baseXp = Math.max(0, Math.round(xpDelta));
  if (baseXp > 0) incOps.xp = baseXp;
  if (context?.simulationMinutesDelta && context.simulationMinutesDelta > 0) {
    incOps['stats.simulationMinutes'] = Math.round(context.simulationMinutesDelta * 10) / 10;
  }
  if (context?.robotCreated) incOps['stats.totalRobots'] = 1;
  if (context?.battleWon) incOps['stats.battleVictories'] = 1;

  const setOps: Record<string, unknown> = { updatedAt: now };
  const maxOps: Record<string, number> = {};
  if (context?.efficiencyScore && context.efficiencyScore > 0) {
    maxOps['stats.bestEfficiency'] = Math.round(context.efficiencyScore);
  }

  let uniqueCompletedCount = 0;
  if (context?.challengeCompleted) {
    const results = await db.collection('challengeresults').find({ userId, completed: true }).toArray();
    uniqueCompletedCount = new Set(results.map((r) => String(r.challengeId))).size;
    setOps['stats.challengesCompleted'] = uniqueCompletedCount;
  }

  const atomicUpdate: Record<string, unknown> = { $set: setOps };
  if (Object.keys(incOps).length > 0) atomicUpdate.$inc = incOps;
  if (Object.keys(maxOps).length > 0) atomicUpdate.$max = maxOps;

  const afterBaseDoc = await usersCol.findOneAndUpdate({ _id: oid }, atomicUpdate, { returnDocument: 'after' });
  if (!afterBaseDoc) return { user: null, newlyUnlockedAchievements: [], leveledUp: false };

  const previousLevel = typeof afterBaseDoc.level === 'number' ? afterBaseDoc.level : 1;
  const candidateAchievements: string[] = [];
  if (context?.robotCreated) candidateAchievements.push('ach_first_robot');
  if (context?.programCompiled) candidateAchievements.push('ach_first_program');
  if (context?.challengeCompleted) {
    candidateAchievements.push('ach_first_challenge');
    if (uniqueCompletedCount >= 3) candidateAchievements.push('ach_three_challenges');
    if ((context.efficiencyScore || 0) >= 85) candidateAchievements.push('ach_efficiency_master');
  }
  if (context?.battleWon) candidateAchievements.push('ach_first_victory');
  if (context?.storyCleared) candidateAchievements.push('ach_story_clear');
  if (context?.robotPublished) candidateAchievements.push('ach_published_bot');

  const existingAchievements = new Set<string>(
    Array.isArray(afterBaseDoc.achievements) ? afterBaseDoc.achievements.map(String) : []
  );
  const newlyUnlockedAchievements: string[] = [];
  const pendingActivities: Array<{ type: string; title: string; subtitle: string; xp: number }> = [];

  for (const achId of candidateAchievements) {
    if (existingAchievements.has(achId)) continue;
    const def = ACHIEVEMENTS.find((a) => a.id === achId);
    if (!def) continue;
    const claim = await usersCol.updateOne(
      { _id: oid, achievements: { $ne: achId } },
      {
        $addToSet: { achievements: achId },
        $inc: { xp: def.xpBonus },
        $set: { updatedAt: now },
      }
    );
    if (claim.modifiedCount === 1) {
      newlyUnlockedAchievements.push(achId);
      pendingActivities.push({
        type: 'achievement_unlocked',
        title: `Achievement: ${def.title}`,
        subtitle: def.description,
        xp: def.xpBonus,
      });
    }
  }

  const latestDoc = newlyUnlockedAchievements.length > 0 ? await usersCol.findOne({ _id: oid }) : afterBaseDoc;
  if (!latestDoc) return { user: null, newlyUnlockedAchievements, leveledUp: false };

  const totalXp = typeof latestDoc.xp === 'number' ? latestDoc.xp : 0;
  const levelInfo = computeLevelFromXp(totalXp);
  const leveledUp = levelInfo.level > previousLevel;

  const unlockableIds = COMPONENT_CATALOG.filter((comp) => comp.unlockLevel <= levelInfo.level).map((c) => c.id);
  const currentUnlocked = new Set<string>(
    Array.isArray(latestDoc.unlockedComponents) ? latestDoc.unlockedComponents.map(String) : []
  );
  const missingComponents = unlockableIds.filter((id) => !currentUnlocked.has(id));

  let finalDoc = latestDoc;
  if (
    latestDoc.level !== levelInfo.level ||
    latestDoc.rank !== levelInfo.rank ||
    missingComponents.length > 0
  ) {
    const syncUpdate: Record<string, unknown> = {
      $set: { level: levelInfo.level, rank: levelInfo.rank, updatedAt: now },
    };
    if (missingComponents.length > 0) {
      syncUpdate.$addToSet = { unlockedComponents: { $each: missingComponents } };
    }
    const updated = await usersCol.findOneAndUpdate({ _id: oid }, syncUpdate, { returnDocument: 'after' });
    if (updated) finalDoc = updated;
  }

  if (pendingActivities.length > 0) {
    await db.collection('activities').insertMany(
      pendingActivities.map((act) => ({ userId, ...act, createdAt: now, updatedAt: now }))
    );
  }

  return {
    user: sanitizeUser(mapMongoUser(finalDoc)),
    newlyUnlockedAchievements,
    leveledUp,
  };
}
