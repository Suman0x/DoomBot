import mongoose, { Schema } from 'mongoose';

const ComponentSchema = new Schema(
  {
    id: { type: String, required: true, unique: true, index: true },
    name: { type: String, required: true },
    category: { type: String, required: true, index: true },
    subType: { type: String, required: true },
    description: { type: String, default: '' },
    weight: Number,
    durability: Number,
    speedBonus: Number,
    accelerationBonus: Number,
    batteryBonus: Number,
    sensorRangeBonus: Number,
    stabilityBonus: Number,
    energyDrainPerSec: Number,
    unlockLevel: { type: Number, default: 1 },
    acceptedSlots: { type: [String], default: [] },
    shape: String,
    width: Number,
    height: Number,
    defaultColor: String,
    statsSummary: String,
  },
  { timestamps: true }
);

export const ComponentModel = mongoose.model('Component', ComponentSchema);

const ChallengeSchema = new Schema(
  {
    id: { type: String, required: true, unique: true, index: true },
    slug: { type: String, required: true, unique: true },
    order: { type: Number, required: true },
    title: { type: String, required: true },
    difficulty: { type: String, required: true },
    xpReward: { type: Number, required: true },
    config: { type: Schema.Types.Mixed },
  },
  { timestamps: true }
);

export const ChallengeModel = mongoose.model('Challenge', ChallengeSchema);

const ChallengeResultSchema = new Schema(
  {
    userId: { type: String, required: true, index: true },
    username: { type: String, required: true },
    robotId: { type: String, required: true, index: true },
    robotName: { type: String, required: true },
    challengeId: { type: String, required: true, index: true },
    completed: { type: Boolean, required: true },
    timeSec: { type: Number, required: true },
    distancePx: { type: Number, required: true },
    collisions: { type: Number, required: true },
    batteryUsedPct: { type: Number, required: true },
    efficiencyScore: { type: Number, required: true, index: true },
    xpEarned: { type: Number, required: true },
    suggestions: { type: [String], default: [] },
  },
  { timestamps: true }
);

ChallengeResultSchema.index({ userId: 1, challengeId: 1, completed: 1 });

export const ChallengeResultModel = mongoose.model('ChallengeResult', ChallengeResultSchema);

const BattleSchema = new Schema(
  {
    mode: { type: String, required: true, index: true },
    playerUserId: { type: String, required: true, index: true },
    playerUsername: { type: String, required: true },
    playerRobotId: { type: String, required: true },
    playerRobotName: { type: String, required: true },
    opponentName: { type: String, required: true },
    isMultiplayer: { type: Boolean, default: false },
    roomId: { type: String },
    winner: { type: String, enum: ['player', 'opponent', 'draw'], required: true },
    playerScore: { type: Number, required: true },
    opponentScore: { type: Number, required: true },
    playerHealthRemaining: { type: Number, required: true },
    durationSec: { type: Number, required: true },
    xpEarned: { type: Number, required: true },
    logs: { type: [String], default: [] },
  },
  { timestamps: true }
);

export const BattleModel = mongoose.model('Battle', BattleSchema);

const AchievementSchema = new Schema(
  {
    id: { type: String, required: true, unique: true },
    title: { type: String, required: true },
    description: { type: String, required: true },
    xpBonus: { type: Number, required: true },
    category: { type: String, required: true },
  },
  { timestamps: true }
);

export const AchievementModel = mongoose.model('Achievement', AchievementSchema);

const ActivitySchema = new Schema(
  {
    userId: { type: String, required: true, index: true },
    type: {
      type: String,
      enum: ['robot_created', 'challenge_completed', 'battle_won', 'achievement_unlocked', 'robot_published'],
      required: true,
    },
    title: { type: String, required: true },
    subtitle: { type: String, required: true },
    xp: { type: Number },
  },
  { timestamps: true }
);

ActivitySchema.index({ userId: 1, createdAt: -1 });

export const ActivityModel = mongoose.model('Activity', ActivitySchema);
