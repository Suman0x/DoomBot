import { AchievementDefinition, RankTitle, RobotAppearance } from '../types';

export const RANK_THRESHOLDS: { minLevel: number; title: RankTitle }[] = [
  { minLevel: 1, title: 'Rookie Engineer' },
  { minLevel: 3, title: 'Junior Engineer' },
  { minLevel: 5, title: 'Engineer' },
  { minLevel: 8, title: 'Senior Engineer' },
  { minLevel: 12, title: 'Robotics Expert' },
  { minLevel: 16, title: 'Robotics Master' },
  { minLevel: 20, title: 'Legendary Engineer' },
];

export function xpRequiredForLevel(level: number): number {
  if (level <= 1) return 0;
  const prev = level - 1;
  return Math.floor(150 * prev * level * 0.65);
}

export function computeLevelFromXp(xp: number): {
  level: number;
  rank: RankTitle;
  currentLevelXp: number;
  nextLevelXp: number;
  progressPct: number;
} {
  // Progressive curve: advancing past level L requires floor(150 * L * (L + 1) * 0.65) total XP
  let level = 1;
  while (level < 50) {
    const nextThreshold = Math.floor(150 * level * (level + 1) * 0.65);
    if (xp < nextThreshold) break;
    level++;
  }
  const prevThreshold = level === 1 ? 0 : Math.floor(150 * (level - 1) * level * 0.65);
  const nextThreshold = Math.floor(150 * level * (level + 1) * 0.65);
  const span = Math.max(1, nextThreshold - prevThreshold);
  const currentLevelXp = xp - prevThreshold;
  const progressPct = Math.min(100, Math.max(0, Math.round((currentLevelXp / span) * 100)));

  let rank: RankTitle = 'Rookie Engineer';
  for (const r of RANK_THRESHOLDS) {
    if (level >= r.minLevel) rank = r.title;
  }

  return {
    level,
    rank,
    currentLevelXp,
    nextLevelXp: span,
    progressPct,
  };
}

export const ACHIEVEMENTS: AchievementDefinition[] = [
  {
    id: 'ach_first_robot',
    title: 'Prototype Online',
    description: 'Design and save your very first modular robot in the Workshop.',
    icon: 'Cpu',
    xpBonus: 100,
    category: 'builder',
  },
  {
    id: 'ach_first_program',
    title: 'Neural Spark',
    description: 'Compile and execute a custom Blockly program on a robot.',
    icon: 'Code2',
    xpBonus: 120,
    category: 'programmer',
  },
  {
    id: 'ach_first_challenge',
    title: 'Field Certified',
    description: 'Complete your first simulation challenge.',
    icon: 'Flag',
    xpBonus: 150,
    category: 'challenger',
  },
  {
    id: 'ach_three_challenges',
    title: 'Systems Integrator',
    description: 'Complete 3 distinct robotics challenges.',
    icon: 'Award',
    xpBonus: 250,
    category: 'challenger',
  },
  {
    id: 'ach_efficiency_master',
    title: 'Zero-Waste Engineer',
    description: 'Achieve an efficiency score of 85+ in any challenge.',
    icon: 'Zap',
    xpBonus: 200,
    category: 'challenger',
  },
  {
    id: 'ach_first_victory',
    title: 'Arena Contender',
    description: 'Win your first match in the Robot Battle Arena.',
    icon: 'Swords',
    xpBonus: 200,
    category: 'battler',
  },
  {
    id: 'ach_story_clear',
    title: 'Overlord Slayer',
    description: 'Defeat Omega Overlord on Level 11 to complete Story Mode.',
    icon: 'Crown',
    xpBonus: 500,
    category: 'challenger',
  },
  {
    id: 'ach_published_bot',
    title: 'Open Source Blueprint',
    description: 'Publish a robot design to the Community Explore hub.',
    icon: 'Share2',
    xpBonus: 150,
    category: 'community',
  },
];

export const APPEARANCE_PRESETS: { name: string; description: string; appearance: RobotAppearance }[] = [
  {
    name: 'Titanium Matte',
    description: 'Clean studio white-titanium & carbon engineering finish',
    appearance: {
      primaryColor: '#D4D4D8',
      secondaryColor: '#27272A',
      ledColor: '#F4F4F5',
      eyeStyle: 'cyclops',
      skin: 'matte_carbon',
      accessory: 'none',
      visualEffect: 'none',
    },
  },
  {
    name: 'Cobalt Interceptor',
    description: 'Precision aerospace slate with cool cobalt telemetry',
    appearance: {
      primaryColor: '#1E293B',
      secondaryColor: '#334155',
      ledColor: '#60A5FA',
      eyeStyle: 'tactical',
      skin: 'brushed_titanium',
      accessory: 'spoiler',
      visualEffect: 'thruster_trail',
    },
  },
  {
    name: 'Crimson Vanguard',
    description: 'Armored combat alloy built for Battle Arena intimidation',
    appearance: {
      primaryColor: '#27272A',
      secondaryColor: '#7F1D1D',
      ledColor: '#F87171',
      eyeStyle: 'dual_optics',
      skin: 'stealth_alloy',
      accessory: 'roll_cage',
      visualEffect: 'overdrive_glow',
    },
  },
  {
    name: 'Hazard Prototype',
    description: 'High-visibility testbed livery for sensor validation',
    appearance: {
      primaryColor: '#1F2937',
      secondaryColor: '#D97706',
      ledColor: '#FBBF24',
      eyeStyle: 'matrix',
      skin: 'hazard_stripe',
      accessory: 'beacon',
      visualEffect: 'none',
    },
  },
];
