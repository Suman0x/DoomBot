export type RankTitle =
  | 'Rookie Engineer'
  | 'Junior Engineer'
  | 'Engineer'
  | 'Senior Engineer'
  | 'Robotics Expert'
  | 'Robotics Master'
  | 'Legendary Engineer';

export type ComponentCategory = 'body' | 'movement' | 'sensor' | 'weapon' | 'additional';

export type AttachmentSlotType =
  | 'core'
  | 'wheel_left'
  | 'wheel_right'
  | 'front'
  | 'rear'
  | 'top'
  | 'side_left'
  | 'side_right';

export interface AttachmentPoint {
  id: string;
  label: string;
  slotType: AttachmentSlotType;
  x: number; // relative to chassis center (-100 to 100)
  y: number; // relative to chassis center (-100 to 100)
  acceptedCategories: ComponentCategory[];
  maxCount?: number;
}

export interface ComponentDefinition {
  id: string;
  name: string;
  category: ComponentCategory;
  subType: string;
  description: string;
  weight: number;
  durability: number;
  speedBonus: number;
  accelerationBonus: number;
  batteryBonus: number;
  sensorRangeBonus: number;
  stabilityBonus: number;
  energyDrainPerSec: number;
  unlockLevel: number;
  acceptedSlots: AttachmentSlotType[];
  shape: 'rect' | 'hex' | 'wedge' | 'circle' | 'track' | 'sensor' | 'dome' | 'blade';
  width: number;
  height: number;
  defaultColor: string;
  statsSummary: string;
  premium?: boolean;
  priceInr?: number;
}

export interface PlacedComponent {
  instanceId: string;
  componentId: string;
  slotId: string;
  x: number;
  y: number;
  rotation: number; // degrees
  scale?: number;
  colorOverride?: string;
  config?: {
    sensitivity?: number;
    powerOutput?: number;
    label?: string;
  };
}

export type RobotEyeStyle = 'visor' | 'dual_optics' | 'cyclops' | 'tactical' | 'matrix';
export type RobotSkinStyle = 'matte_carbon' | 'brushed_titanium' | 'stealth_alloy' | 'hazard_stripe' | 'cyber_grid';
export type RobotEffectStyle = 'none' | 'thruster_trail' | 'scan_pulse' | 'overdrive_glow';

export interface RobotAppearance {
  primaryColor: string;
  secondaryColor: string;
  ledColor: string;
  eyeStyle: RobotEyeStyle;
  skin: RobotSkinStyle;
  accessory: 'none' | 'antenna' | 'spoiler' | 'roll_cage' | 'beacon';
  visualEffect: RobotEffectStyle;
}

export interface RobotStats {
  speed: number; // 0-100
  acceleration: number; // 0-100
  weight: number; // kg
  durability: number; // 0-100
  batteryCapacity: number; // mAh / energy units
  sensorRange: number; // px
  stability: number; // 0-100
  performanceScore: number; // 0-1000
}

export interface MpPlayerSnapshot {
  userId: string;
  username: string;
  robotId: string;
  robotName: string;
  chassisType?: string;
  components?: PlacedComponent[];
  appearance?: Partial<RobotAppearance>;
  abilityType?: string;
  abilityLabel?: string;
  weaponType?: string;
  weaponLabel?: string;
  abilityCooldownSec?: number;
  abilityMaxCooldownSec?: number;
  abilityActive?: boolean;
  strikeCooldownSec?: number;
  strikeMaxCooldownSec?: number;
  secondaryWeaponType?: string;
  secondaryWeaponLabel?: string;
  secondaryStrikeCooldownSec?: number;
  secondaryStrikeMaxCooldownSec?: number;
  boosting?: boolean;
  throttle?: number;
  controlMode?: 'manual' | 'autonomous';
  ready?: boolean;
  rematchRequested?: boolean;
  disconnected?: boolean;
  empSlowed?: boolean;
  frostSlowed?: boolean;
  burning?: boolean;
  overcharged?: boolean;
  brownout?: boolean;
  hasFlag?: boolean;
  x: number;
  y: number;
  angle: number;
  hp: number;
  energy?: number;
  score: number;
  damageDealt?: number;
  damageTaken?: number;
  collisions?: number;
  abilitiesUsed?: number;
  peakSpeed?: number;
  energyEfficiency?: number;
  lastInputSeq?: number;
}

export interface MpRoomSnapshot {
  roomId: string;
  mode: BattleMode;
  layout?: ArenaLayoutPreset;
  environment?: ArenaEnvironmentId;
  status: 'lobby' | 'countdown' | 'running' | 'finished';
  countdownSec?: number;
  elapsedSec: number;
  timeLimitSec?: number;
  sumoRadius?: number;
  flagPos?: { x: number; y: number };
  suddenDeath?: boolean;
  spectatorCount?: number;
  repairCrate?: { x: number; y: number; kind?: 'repair' | 'overcharge' } | null;
  projectiles?: {
    id?: number;
    x: number;
    y: number;
    z?: number;
    angle: number;
    kind?: 'plasma' | 'missile' | 'flak' | 'mortar' | 'vulcan' | 'harpoon';
    landX?: number;
    landY?: number;
  }[];
  envBarriers?: EnvBreakableBarrierSnapshot[];
  envPlates?: EnvPressurePlateSnapshot[];
  logs?: string[];
  winnerIndex?: number;
  forfeitReason?: string;
  players: MpPlayerSnapshot[];
}

export interface MpPublicRoomListing {
  roomId: string;
  mode: BattleMode;
  layout: ArenaLayoutPreset;
  environment?: ArenaEnvironmentId;
  status: 'lobby' | 'countdown' | 'running';
  hostUsername: string;
  playerCount: number;
  spectatorCount: number;
}

export type RobotInstruction =
  | { id: string; blockId?: string; type: 'MOVE_FORWARD'; speed?: number }
  | { id: string; blockId?: string; type: 'MOVE_BACKWARD'; speed?: number }
  | { id: string; blockId?: string; type: 'TURN_LEFT'; angle?: number }
  | { id: string; blockId?: string; type: 'TURN_RIGHT'; angle?: number }
  | { id: string; blockId?: string; type: 'STOP' }
  | { id: string; blockId?: string; type: 'SET_MOTOR_SPEED'; speed: number }
  | { id: string; blockId?: string; type: 'WAIT'; seconds: number }
  | { id: string; blockId?: string; type: 'SET_VAR'; name: string; value: RobotExpression }
  | { id: string; blockId?: string; type: 'CHANGE_VAR'; name: string; delta: RobotExpression }
  | { id: string; blockId?: string; type: 'IF'; condition: RobotCondition; thenBranch: RobotInstruction[]; elseBranch?: RobotInstruction[] }
  | { id: string; blockId?: string; type: 'REPEAT'; count: number; body: RobotInstruction[] }
  | { id: string; blockId?: string; type: 'FOREVER'; body: RobotInstruction[] }
  | { id: string; blockId?: string; type: 'ACTIVATE_ABILITY' }
  | { id: string; blockId?: string; type: 'STRIKE' }
  | { id: string; blockId?: string; type: 'STRAFE_LEFT' }
  | { id: string; blockId?: string; type: 'STRAFE_RIGHT' }
  | { id: string; blockId?: string; type: 'FACE_ENEMY' }
  | { id: string; blockId?: string; type: 'CHASE_ENEMY'; speed?: number }
  | { id: string; blockId?: string; type: 'ORBIT_ENEMY'; direction: 'LEFT' | 'RIGHT' }
  | { id: string; blockId?: string; type: 'HOLD_CENTER' }
  | { id: string; blockId?: string; type: 'RETREAT_FROM_ENEMY' };

export type RobotCondition =
  | { kind: 'OBSTACLE_DETECTED' }
  | { kind: 'TOUCH_ACTIVATED' }
  | { kind: 'ABILITY_READY' }
  | { kind: 'ENEMY_WITHIN'; distancePx: number }
  | { kind: 'HP_BELOW'; pct: number }
  | { kind: 'COMPARE'; left: RobotExpression; op: 'EQ' | 'NEQ' | 'LT' | 'LTE' | 'GT' | 'GTE'; right: RobotExpression }
  | { kind: 'LOGIC'; op: 'AND' | 'OR'; left: RobotCondition; right: RobotCondition }
  | { kind: 'NOT'; operand: RobotCondition };

export type RobotExpression =
  | { kind: 'NUMBER'; value: number }
  | { kind: 'VAR'; name: string }
  | { kind: 'SENSOR_DISTANCE' }
  | { kind: 'SENSOR_DISTANCE_LEFT' }
  | { kind: 'SENSOR_DISTANCE_RIGHT' }
  | { kind: 'SENSOR_BATTERY' }
  | { kind: 'SENSOR_LIGHT' }
  | { kind: 'ENEMY_DISTANCE' }
  | { kind: 'ENEMY_ANGLE' }
  | { kind: 'SELF_HP' }
  | { kind: 'ARENA_CENTER_DIST' }
  | { kind: 'ZONE_DISTANCE' };

export interface CompiledRobotProgram {
  version: number;
  onStart: RobotInstruction[];
  onObstacle: RobotInstruction[];
  onLowBattery: RobotInstruction[];
  variables: string[];
  blockCount: number;
}

export interface RobotProgramData {
  workspaceJson: Record<string, unknown>;
  compiled: CompiledRobotProgram;
  updatedAt: string;
}

export interface RobotDesign {
  id: string;
  ownerId: string;
  ownerUsername?: string;
  name: string;
  description: string;
  chassisType: string;
  components: PlacedComponent[];
  appearance: RobotAppearance;
  stats: RobotStats;
  program: RobotProgramData;
  isPublished: boolean;
  likes: number;
  likedBy?: string[];
  clonesCount: number;
  remixedFromId?: string;
  createdAt: string;
  updatedAt: string;
}

export type AvatarIconStyle =
  | 'initials'
  | 'cpu'
  | 'bot'
  | 'swords'
  | 'zap'
  | 'shield'
  | 'crown'
  | 'img_robot'
  | 'img_mecha'
  | 'img_hacker'
  | 'img_gamer'
  | 'img_gamer_pro'
  | 'img_assassin'
  | 'img_knight'
  | 'img_swordsman'
  | 'img_barbarian'
  | 'img_magician'
  | 'img_ghost'
  | 'img_boss'
  | 'img_pilot'
  | 'img_character'
  | 'img_otaku'
  | 'img_sailor';

export interface StoryProgress {
  highestUnlockedLevel: number;
  completedLevels: number[];
  bestScores: Record<string, number>;
  stars?: Record<string, number>;
  bossDefeated: boolean;
}

export interface StoryOpponentSpec {
  name: string;
  role: string;
  difficulty: 'Easy' | 'Medium' | 'Hard' | 'Boss';
  aiStyle: 'skirmisher' | 'brawler' | 'bruiser' | 'hunter' | 'disruptor' | 'boss';
  loadoutSummary: string;
  counterTip: string;
  speed: number;
  durability: number;
  stability: number;
  weight: number;
  color: number;
  /** Optional real combat scaling for Story Mode progression */
  maxHp?: number;
  damageMult?: number;
  cooldownMult?: number;
  aimErrorDeg?: number;
  abilityChance?: number;
}

export interface StoryLevelDefinition {
  level: number;
  slug: string;
  act: 1 | 2 | 3;
  actTitle: string;
  title: string;
  subtitle: string;
  briefing: string;
  arena: ArenaEnvironmentId;
  layout: ArenaLayoutPreset;
  mode: BattleMode;
  timeLimitSec: number;
  xpReward: number;
  isBoss?: boolean;
  isFinalBoss?: boolean;
  rewardChip?: string;
  lockedTeaser?: string;
  recommendedTip: string;
  opponent: StoryOpponentSpec;
}

export interface UserProfile {
  id: string;
  username: string;
  email: string;
  avatarColor: string;
  avatarIcon?: AvatarIconStyle;
  featuredRobotId?: string;
  bio: string;
  xp: number;
  level: number;
  rank: RankTitle;
  elo?: number;
  unlockedComponents: string[];
  achievements: string[];
  entitlements?: UserEntitlements;
  storyProgress?: StoryProgress;
  stats: {
    totalRobots: number;
    challengesCompleted: number;
    battleVictories: number;
    simulationMinutes: number;
    bestEfficiency: number;
  };
  createdAt: string;
}

export interface ChallengeObstacle {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  type: 'wall' | 'crate' | 'hazard' | 'moving';
  vx?: number;
  vy?: number;
}

export interface ChallengeCollectible {
  id: string;
  x: number;
  y: number;
  points: number;
}

export interface ChallengeDefinition {
  id: string;
  slug: string;
  order: number;
  title: string;
  description: string;
  difficulty: 'Beginner' | 'Intermediate' | 'Advanced' | 'Expert';
  objectives: string[];
  arenaWidth: number;
  arenaHeight: number;
  startX: number;
  startY: number;
  startAngle: number;
  goalZone?: { x: number; y: number; radius: number; label?: string };
  obstacles: ChallengeObstacle[];
  collectibles: ChallengeCollectible[];
  completionType:
    | 'reach_goal'
    | 'collect_all'
    | 'survive_time'
    | 'efficiency_goal'
    | 'speed_goal'
    | 'precision_park';
  timeLimitSec: number;
  targetSurviveSec?: number;
  maxCollisions?: number;
  minBatteryRemaining?: number;
  xpReward: number;
  recommendedProgramHint: string;
}

export interface ChallengeResultRecord {
  id: string;
  userId: string;
  username?: string;
  robotId: string;
  robotName?: string;
  challengeId: string;
  completed: boolean;
  timeSec: number;
  distancePx: number;
  collisions: number;
  batteryUsedPct: number;
  efficiencyScore: number;
  xpEarned: number;
  suggestions: string[];
  createdAt: string;
}

export type BattleMode = 'last_standing' | 'sumo' | 'king_of_arena' | 'capture_flag';

export type ArenaLayoutPreset = 'standard' | 'open_pit' | 'hazard_cross';

export type ArenaEnvironmentId = 'battlebox' | 'cryo_vault' | 'orbital_deck' | 'overgrown_ruin' | 'obsidian_core';

export interface EnvBreakableBarrierSnapshot {
  id: string;
  x: number;
  y: number;
  r: number;
  hp: number;
  maxHp: number;
  kind: 'cryo_crystal' | 'sandstone_ruin';
}

export interface EnvPressurePlateSnapshot {
  id: string;
  x: number;
  y: number;
  r: number;
  armingSec: number;
  cooldownSec: number;
}

export type BattleAbilityType =
  | 'overdrive_dash'
  | 'emp_pulse'
  | 'kinetic_brace'
  | 'hydraulic_flipper'
  | 'napalm_surge'
  | 'gravity_slam'
  | 'vortex_pull'
  | 'overload_burst'
  | 'oil_slick'
  | 'frost_nova'
  | 'chain_lightning'
  | 'grapple_suplex'
  | 'saw_cyclone'
  | 'plasma_barrage'
  | 'orbital_beam'
  | 'solar_flare'
  | 'aegis_fortress';

export type BattleWeaponType =
  | 'kinetic_spinner'
  | 'piston_ram'
  | 'plasma_laser'
  | 'flame_sweep'
  | 'railgun_slug'
  | 'missile_salvo'
  | 'seismic_hammer'
  | 'arc_emitter'
  | 'cryo_beam'
  | 'scatter_flak'
  | 'grapple_harpoon'
  | 'cluster_mortar'
  | 'vulcan_burst'
  | 'sonic_repulsor';

export interface BattleReplayFrame {
  t: number;
  p1x: number;
  p1y: number;
  p1a: number;
  p1hp: number;
  p2x: number;
  p2y: number;
  p2a: number;
  p2hp: number;
  sumoRadius?: number;
  flagX?: number;
  flagY?: number;
}

export interface BattleTelemetry {
  damageDealt: number;
  damageTaken: number;
  collisions: number;
  abilitiesUsed: number;
  peakSpeed: number;
  zoneControlSec: number;
  energyEfficiency: number;
}

export interface BattleRecord {
  id: string;
  mode: BattleMode;
  playerUserId: string;
  playerUsername?: string;
  playerRobotId: string;
  playerRobotName?: string;
  opponentName: string;
  isMultiplayer: boolean;
  roomId?: string;
  winner: 'player' | 'opponent' | 'draw';
  playerScore: number;
  opponentScore: number;
  playerHealthRemaining: number;
  durationSec: number;
  xpEarned: number;
  logs: string[];
  createdAt: string;
}

export interface AchievementDefinition {
  id: string;
  title: string;
  description: string;
  icon: string;
  xpBonus: number;
  category: 'builder' | 'programmer' | 'challenger' | 'battler' | 'community';
}

export interface ActivityItem {
  id: string;
  type: 'robot_created' | 'challenge_completed' | 'battle_won' | 'achievement_unlocked' | 'robot_published';
  title: string;
  subtitle: string;
  xp?: number;
  createdAt: string;
}

export interface UserEntitlements {
  proPass: boolean;
  proPassPurchasedAt?: string;
  apexParts?: boolean;
  apexPartsPurchasedAt?: string;
  supporter: boolean;
  totalSupportedInr?: number;
  activeSubscriptionPlanId?: 'pro_monthly' | 'pro_yearly';
  activeSubscriptionStatus?: BillingSubscriptionStatus;
  subscriptionCurrentEnd?: string;
}

export type BillingOrderStatus = 'created' | 'paid' | 'failed';

export type BillingSubscriptionStatus =
  | 'created'
  | 'authenticated'
  | 'active'
  | 'pending'
  | 'halted'
  | 'cancelled'
  | 'completed'
  | 'expired';

export interface BillingOrderRecord {
  id: string;
  razorpayOrderId: string;
  razorpayPaymentId?: string;
  productType: 'pro_pass' | 'apex_parts' | 'support';
  userId?: string;
  userEmail?: string;
  supporterName?: string;
  supporterMessage?: string;
  amountPaise: number;
  currency: 'INR';
  status: BillingOrderStatus;
  createdAt: string;
  paidAt?: string;
}

export interface BillingSubscriptionRecord {
  id: string;
  razorpaySubscriptionId: string;
  razorpayPlanId: string;
  planId: 'pro_monthly' | 'pro_yearly';
  userId: string;
  status: BillingSubscriptionStatus;
  currentStart?: string;
  currentEnd?: string;
  cancelAtPeriodEnd?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface BillingPlansResponse {
  configured: boolean;
  subscriptionsConfigured: boolean;
  keyId: string | null;
  currency: 'INR';
  supportPresets: Array<{
    id: string;
    label: string;
    amountInr: number;
    amountPaise: number;
    description: string;
  }>;
  proPass: {
    id: 'pro_pass';
    name: string;
    tagline: string;
    amountInr: number;
    amountPaise: number;
    currency: 'INR';
    billingType: 'one_time';
    features: string[];
  };
  subscriptions: Array<{
    id: 'pro_monthly' | 'pro_yearly';
    name: string;
    interval: 'monthly' | 'yearly';
    amountInr: number;
    amountPaise: number;
    currency: 'INR';
    billingType: 'subscription';
    badge?: string;
    features: string[];
    available: boolean;
  }>;
}

export interface BillingStatusResponse {
  entitlements: UserEntitlements;
  activeSubscription: BillingSubscriptionRecord | null;
  recentOrders: BillingOrderRecord[];
  hasProAccess: boolean;
}
