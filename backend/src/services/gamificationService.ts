import { ACHIEVEMENTS, UserProfile } from '@doombot/shared';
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
    storyCleared?: boolean;
    robotPublished?: boolean;
    simulationMinutesDelta?: number;
  }
): Promise<{
  user: UserProfile | null;
  newlyUnlockedAchievements: string[];
  leveledUp: boolean;
}> {
  const candidateIds = new Set<string>();
  let challengesCompletedSet: number | undefined;

  if (context?.robotCreated) {
    candidateIds.add('ach_first_robot');
  }
  if (context?.programCompiled) {
    candidateIds.add('ach_first_program');
  }
  if (context?.challengeCompleted) {
    const allResults = await dataStore.listChallengeResultsByUser(userId);
    const uniqueCompleted = new Set(allResults.filter((r) => r.completed).map((r) => r.challengeId));
    challengesCompletedSet = uniqueCompleted.size;
    candidateIds.add('ach_first_challenge');
    if (uniqueCompleted.size >= 3) candidateIds.add('ach_three_challenges');
    if ((context.efficiencyScore || 0) >= 85) candidateIds.add('ach_efficiency_master');
  }
  if (context?.battleWon) {
    candidateIds.add('ach_first_victory');
  }
  if (context?.storyCleared) {
    candidateIds.add('ach_story_clear');
  }
  if (context?.robotPublished) {
    candidateIds.add('ach_published_bot');
  }

  const candidateAchievements = Array.from(candidateIds)
    .map((id) => ACHIEVEMENTS.find((a) => a.id === id))
    .filter((def): def is NonNullable<typeof def> => Boolean(def))
    .map((def) => ({ id: def.id, xpBonus: def.xpBonus }));

  const result = await dataStore.applyAtomicGamification(userId, {
    xpDelta,
    robotsDelta: context?.robotCreated ? 1 : undefined,
    battleVictoriesDelta: context?.battleWon ? 1 : undefined,
    simulationMinutesDelta: context?.simulationMinutesDelta,
    bestEfficiencyCandidate: context?.efficiencyScore,
    challengesCompletedSet,
    candidateAchievements,
  });

  for (const achId of result.newlyUnlockedAchievements) {
    const def = ACHIEVEMENTS.find((a) => a.id === achId);
    if (def) {
      await dataStore.addActivity(userId, {
        type: 'achievement_unlocked',
        title: `Achievement: ${def.title}`,
        subtitle: def.description,
        xp: def.xpBonus,
      });
    }
  }

  return result;
}
