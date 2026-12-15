import { z } from 'zod';

export const usernameSchema = z
  .string()
  .trim()
  .min(3, 'Username must be at least 3 characters')
  .max(24, 'Username must be at most 24 characters')
  .regex(/^[a-zA-Z0-9_-]+$/, 'Username can only contain letters, numbers, - and _');

export const registerSchema = z.object({
  username: usernameSchema,
  email: z.string().email('Please enter a valid email address'),
  password: z.string().min(6, 'Password must be at least 6 characters').max(100),
});

export const avatarIconSchema = z.enum(['initials', 'cpu', 'bot', 'swords', 'zap', 'shield', 'crown']);

export const updateProfileSchema = z.object({
  username: usernameSchema.optional(),
  bio: z.string().max(240, 'Bio must be at most 240 characters').optional(),
  avatarColor: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/, 'Avatar color must be a valid 6-digit hex color')
    .optional(),
  avatarIcon: avatarIconSchema.optional(),
  featuredRobotId: z.string().max(64).optional(),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required'),
  newPassword: z.string().min(6, 'New password must be at least 6 characters').max(100),
});

export const googleAuthSchema = z
  .object({
    credential: z.string().min(1).optional(),
    accessToken: z.string().min(1).optional(),
  })
  .refine((d) => Boolean(d.credential || d.accessToken), 'Google credential or access token is required');

export const loginSchema = z.object({
  email: z.string().email('Please enter a valid email address'),
  password: z.string().min(1, 'Password is required'),
});

export const placedComponentSchema = z.object({
  instanceId: z.string(),
  componentId: z.string(),
  slotId: z.string(),
  x: z.number(),
  y: z.number(),
  rotation: z.number(),
  scale: z.number().optional(),
  colorOverride: z.string().optional(),
  config: z
    .object({
      sensitivity: z.number().optional(),
      powerOutput: z.number().optional(),
      label: z.string().optional(),
    })
    .optional(),
});

export const robotAppearanceSchema = z.object({
  primaryColor: z.string(),
  secondaryColor: z.string(),
  ledColor: z.string(),
  eyeStyle: z.enum(['visor', 'dual_optics', 'cyclops', 'tactical', 'matrix']),
  skin: z.enum(['matte_carbon', 'brushed_titanium', 'stealth_alloy', 'hazard_stripe', 'cyber_grid']),
  accessory: z.enum(['none', 'antenna', 'spoiler', 'roll_cage', 'beacon']),
  visualEffect: z.enum(['none', 'thruster_trail', 'scan_pulse', 'overdrive_glow']),
});

export const createRobotSchema = z.object({
  name: z.string().min(2).max(40),
  description: z.string().max(300).optional().default(''),
  chassisType: z.string().default('body_basic'),
  components: z.array(placedComponentSchema).default([]),
  appearance: robotAppearanceSchema.optional(),
  program: z
    .object({
      workspaceJson: z.record(z.unknown()),
      compiled: z.any(),
      updatedAt: z.string().optional(),
    })
    .optional(),
  isPublished: z.boolean().optional().default(false),
});

export const updateRobotSchema = createRobotSchema.partial();

export const submitChallengeSchema = z.object({
  robotId: z.string(),
  challengeId: z.string(),
  completed: z.boolean(),
  timeSec: z.number().min(0),
  distancePx: z.number().min(0),
  collisions: z.number().int().min(0),
  batteryUsedPct: z.number().min(0).max(100),
  efficiencyScore: z.number().min(0).max(100),
});

export const submitBattleSchema = z.object({
  mode: z.enum(['last_standing', 'sumo', 'king_of_arena', 'capture_flag']),
  playerRobotId: z.string(),
  opponentName: z.string(),
  isMultiplayer: z.boolean().default(false),
  roomId: z.string().optional(),
  winner: z.enum(['player', 'opponent', 'draw']),
  playerScore: z.number(),
  opponentScore: z.number(),
  playerHealthRemaining: z.number().min(0).max(100),
  durationSec: z.number().min(0),
  logs: z.array(z.string()).default([]),
});
