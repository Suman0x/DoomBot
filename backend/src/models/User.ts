import mongoose, { Schema, Document } from 'mongoose';
import { AvatarIconStyle, RankTitle, StoryProgress, UserEntitlements } from '@doombot/shared';

export interface IUserDoc extends Document {
  username: string;
  email: string;
  googleId?: string;
  passwordHash: string;
  avatarColor: string;
  avatarIcon: AvatarIconStyle;
  featuredRobotId: string;
  bio: string;
  xp: number;
  level: number;
  rank: RankTitle;
  elo: number;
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
  createdAt: Date;
  updatedAt: Date;
}

const UserSchema = new Schema<IUserDoc>(
  {
    username: { type: String, required: true, unique: true, trim: true, index: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true, index: true },
    googleId: { type: String, sparse: true, index: true },
    passwordHash: { type: String, required: true },
    avatarColor: { type: String, default: '#A3E635' },
    avatarIcon: { type: String, default: 'initials' },
    featuredRobotId: { type: String, default: '' },
    bio: { type: String, default: 'Robotics engineer building autonomous machines.' },
    xp: { type: Number, default: 0, index: true },
    level: { type: Number, default: 1 },
    rank: { type: String, default: 'Rookie Engineer' },
    elo: { type: Number, default: 1000, index: true },
    unlockedComponents: { type: [String], default: [] },
    achievements: { type: [String], default: [] },
    entitlements: {
      proPass: { type: Boolean, default: false },
      proPassPurchasedAt: { type: String },
      supporter: { type: Boolean, default: false },
      totalSupportedInr: { type: Number, default: 0 },
      activeSubscriptionPlanId: { type: String },
      activeSubscriptionStatus: { type: String },
      subscriptionCurrentEnd: { type: String },
    },
    storyProgress: {
      highestUnlockedLevel: { type: Number, default: 1 },
      completedLevels: { type: [Number], default: [] },
      bestScores: { type: Schema.Types.Mixed, default: {} },
      stars: { type: Schema.Types.Mixed, default: {} },
      bossDefeated: { type: Boolean, default: false },
    },
    stats: {
      totalRobots: { type: Number, default: 0 },
      challengesCompleted: { type: Number, default: 0 },
      battleVictories: { type: Number, default: 0 },
      simulationMinutes: { type: Number, default: 0 },
      bestEfficiency: { type: Number, default: 0 },
    },
  },
  { timestamps: true }
);

UserSchema.index({ elo: -1, 'stats.battleVictories': -1, xp: -1 });
UserSchema.index({ 'stats.challengesCompleted': -1, xp: -1 });

export const UserModel = mongoose.model<IUserDoc>('User', UserSchema);
