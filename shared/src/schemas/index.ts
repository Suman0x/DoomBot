import { z } from 'zod';
import type { CompiledRobotProgram, RobotCondition, RobotInstruction } from '../types';

const hexColorSchema = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}$/, 'Color must be a valid 6-digit hex color');

const MAX_PROGRAM_DEPTH = 12;
const MAX_PROGRAM_NODES = 500;
const MAX_WORKSPACE_JSON_BYTES = 200_000;
const MAX_WORKSPACE_TOP_KEYS = 32;

function isWithinJsonBounds(value: unknown, maxDepth: number, maxNodes: number): boolean {
  const stack: { node: unknown; depth: number }[] = [{ node: value, depth: 0 }];
  let nodes = 0;
  const seen = new WeakSet<object>();

  while (stack.length > 0) {
    const { node, depth } = stack.pop()!;
    if (depth > maxDepth) return false;
    nodes += 1;
    if (nodes > maxNodes) return false;

    if (node !== null && typeof node === 'object') {
      if (seen.has(node)) return false;
      seen.add(node);
      if (Array.isArray(node)) {
        for (let i = 0; i < node.length; i++) {
          stack.push({ node: node[i], depth: depth + 1 });
        }
      } else {
        for (const v of Object.values(node as Record<string, unknown>)) {
          stack.push({ node: v, depth: depth + 1 });
        }
      }
    }
  }
  return true;
}

const robotExpressionSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('NUMBER'), value: z.number().finite().min(-1_000_000).max(1_000_000) }),
  z.object({ kind: z.literal('VAR'), name: z.string().trim().min(1).max(64) }),
  z.object({ kind: z.literal('SENSOR_DISTANCE') }),
  z.object({ kind: z.literal('SENSOR_DISTANCE_LEFT') }),
  z.object({ kind: z.literal('SENSOR_DISTANCE_RIGHT') }),
  z.object({ kind: z.literal('SENSOR_BATTERY') }),
  z.object({ kind: z.literal('SENSOR_LIGHT') }),
  z.object({ kind: z.literal('ENEMY_DISTANCE') }),
  z.object({ kind: z.literal('ENEMY_ANGLE') }),
  z.object({ kind: z.literal('SELF_HP') }),
  z.object({ kind: z.literal('ARENA_CENTER_DIST') }),
  z.object({ kind: z.literal('ZONE_DISTANCE') }),
]);

const robotConditionCoreSchema: z.ZodType<RobotCondition> = z.lazy(() =>
  z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('OBSTACLE_DETECTED') }),
    z.object({ kind: z.literal('TOUCH_ACTIVATED') }),
    z.object({ kind: z.literal('ABILITY_READY') }),
    z.object({ kind: z.literal('ENEMY_WITHIN'), distancePx: z.number().finite().min(0).max(5000) }),
    z.object({ kind: z.literal('HP_BELOW'), pct: z.number().finite().min(0).max(100) }),
    z.object({
      kind: z.literal('COMPARE'),
      left: robotExpressionSchema,
      op: z.enum(['EQ', 'NEQ', 'LT', 'LTE', 'GT', 'GTE']),
      right: robotExpressionSchema,
    }),
    z.object({
      kind: z.literal('LOGIC'),
      op: z.enum(['AND', 'OR']),
      left: robotConditionCoreSchema,
      right: robotConditionCoreSchema,
    }),
    z.object({
      kind: z.literal('NOT'),
      operand: robotConditionCoreSchema,
    }),
  ])
);

const baseInstFields = {
  id: z.string().max(80),
  blockId: z.string().max(80).optional(),
};

const robotInstructionCoreSchema: z.ZodType<RobotInstruction> = z.lazy(() =>
  z.discriminatedUnion('type', [
    z.object({ ...baseInstFields, type: z.literal('MOVE_FORWARD'), speed: z.number().finite().min(0).max(200).optional() }),
    z.object({ ...baseInstFields, type: z.literal('MOVE_BACKWARD'), speed: z.number().finite().min(0).max(200).optional() }),
    z.object({ ...baseInstFields, type: z.literal('TURN_LEFT'), angle: z.number().finite().min(-3600).max(3600).optional() }),
    z.object({ ...baseInstFields, type: z.literal('TURN_RIGHT'), angle: z.number().finite().min(-3600).max(3600).optional() }),
    z.object({ ...baseInstFields, type: z.literal('STOP') }),
    z.object({ ...baseInstFields, type: z.literal('SET_MOTOR_SPEED'), speed: z.number().finite().min(0).max(200) }),
    z.object({ ...baseInstFields, type: z.literal('WAIT'), seconds: z.number().finite().min(0).max(60) }),
    z.object({ ...baseInstFields, type: z.literal('SET_VAR'), name: z.string().trim().min(1).max(64), value: robotExpressionSchema }),
    z.object({ ...baseInstFields, type: z.literal('CHANGE_VAR'), name: z.string().trim().min(1).max(64), delta: robotExpressionSchema }),
    z.object({
      ...baseInstFields,
      type: z.literal('IF'),
      condition: robotConditionCoreSchema,
      thenBranch: z.array(robotInstructionCoreSchema).max(64),
      elseBranch: z.array(robotInstructionCoreSchema).max(64).optional(),
    }),
    z.object({
      ...baseInstFields,
      type: z.literal('REPEAT'),
      count: z.number().int().min(0).max(1000),
      body: z.array(robotInstructionCoreSchema).max(64),
    }),
    z.object({
      ...baseInstFields,
      type: z.literal('FOREVER'),
      body: z.array(robotInstructionCoreSchema).max(64),
    }),
    z.object({ ...baseInstFields, type: z.literal('ACTIVATE_ABILITY') }),
    z.object({ ...baseInstFields, type: z.literal('STRIKE') }),
    z.object({ ...baseInstFields, type: z.literal('STRAFE_LEFT') }),
    z.object({ ...baseInstFields, type: z.literal('STRAFE_RIGHT') }),
    z.object({ ...baseInstFields, type: z.literal('FACE_ENEMY') }),
    z.object({ ...baseInstFields, type: z.literal('CHASE_ENEMY'), speed: z.number().finite().min(0).max(200).optional() }),
    z.object({ ...baseInstFields, type: z.literal('ORBIT_ENEMY'), direction: z.enum(['LEFT', 'RIGHT']) }),
    z.object({ ...baseInstFields, type: z.literal('HOLD_CENTER') }),
    z.object({ ...baseInstFields, type: z.literal('RETREAT_FROM_ENEMY') }),
  ])
);

const compiledProgramCoreSchema = z.object({
  version: z.number().int().min(1).max(10).default(1),
  onStart: z.array(robotInstructionCoreSchema).max(128).default([]),
  onObstacle: z.array(robotInstructionCoreSchema).max(64).default([]),
  onLowBattery: z.array(robotInstructionCoreSchema).max(64).default([]),
  variables: z.array(z.string().trim().min(1).max(64)).max(64).default([]),
  blockCount: z.number().int().min(0).max(2000).default(0),
});

export const compiledRobotProgramSchema: z.ZodType<CompiledRobotProgram, z.ZodTypeDef, unknown> = z
  .custom<unknown>((val) => isWithinJsonBounds(val, MAX_PROGRAM_DEPTH, MAX_PROGRAM_NODES), {
    message: 'Compiled program exceeds maximum nesting depth or node count',
  })
  .pipe(compiledProgramCoreSchema);

export const workspaceJsonSchema = z
  .record(z.unknown())
  .refine((v) => Object.keys(v).length <= MAX_WORKSPACE_TOP_KEYS, {
    message: `Workspace JSON cannot have more than ${MAX_WORKSPACE_TOP_KEYS} top-level keys`,
  })
  .refine((v) => {
    try {
      return JSON.stringify(v).length <= MAX_WORKSPACE_JSON_BYTES;
    } catch {
      return false;
    }
  }, { message: 'Workspace JSON exceeds maximum allowed size' });

export const usernameSchema = z
  .string()
  .trim()
  .min(3, 'Username must be at least 3 characters')
  .max(24, 'Username must be at most 24 characters')
  .regex(/^[a-zA-Z0-9_-]+$/, 'Username can only contain letters, numbers, - and _');

export const avatarIconSchema = z.enum([
  'initials',
  'cpu',
  'bot',
  'swords',
  'zap',
  'shield',
  'crown',
  'img_robot',
  'img_mecha',
  'img_hacker',
  'img_gamer',
  'img_gamer_pro',
  'img_assassin',
  'img_knight',
  'img_swordsman',
  'img_barbarian',
  'img_magician',
  'img_ghost',
  'img_boss',
  'img_pilot',
  'img_character',
  'img_otaku',
  'img_sailor',
]);

export const registerSchema = z.object({
  username: usernameSchema,
  email: z.string().trim().email('Please enter a valid email address').max(254),
  password: z.string().min(6, 'Password must be at least 6 characters').max(100),
  avatarIcon: avatarIconSchema.optional(),
});

export const updateProfileSchema = z.object({
  username: usernameSchema.optional(),
  bio: z.string().trim().max(240, 'Bio must be at most 240 characters').optional(),
  avatarColor: hexColorSchema.optional(),
  avatarIcon: avatarIconSchema.optional(),
  featuredRobotId: z.string().trim().max(64).optional(),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required').max(128),
  newPassword: z.string().min(6, 'New password must be at least 6 characters').max(100),
});

export const googleAuthSchema = z
  .object({
    credential: z.string().min(1).max(4096).optional(),
    accessToken: z.string().min(1).max(4096).optional(),
    avatarIcon: avatarIconSchema.optional(),
  })
  .refine((d) => Boolean(d.credential || d.accessToken), 'Google credential or access token is required');

export const loginSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address').max(254),
  password: z.string().min(1, 'Password is required').max(128),
});

export const placedComponentSchema = z.object({
  instanceId: z.string().trim().min(1).max(64),
  componentId: z.string().trim().min(1).max(64),
  slotId: z.string().trim().min(1).max(64),
  x: z.number().finite().min(-1000).max(1000),
  y: z.number().finite().min(-1000).max(1000),
  rotation: z.number().finite().min(-3600).max(3600),
  scale: z.number().finite().min(0.1).max(5).optional(),
  colorOverride: hexColorSchema.optional(),
  config: z
    .object({
      sensitivity: z.number().finite().min(0).max(1000).optional(),
      powerOutput: z.number().finite().min(0).max(1000).optional(),
      label: z.string().trim().max(48).optional(),
    })
    .optional(),
});

export const robotAppearanceSchema = z.object({
  primaryColor: hexColorSchema,
  secondaryColor: hexColorSchema,
  ledColor: hexColorSchema,
  eyeStyle: z.enum(['visor', 'dual_optics', 'cyclops', 'tactical', 'matrix']),
  skin: z.enum(['matte_carbon', 'brushed_titanium', 'stealth_alloy', 'hazard_stripe', 'cyber_grid']),
  accessory: z.enum(['none', 'antenna', 'spoiler', 'roll_cage', 'beacon']),
  visualEffect: z.enum(['none', 'thruster_trail', 'scan_pulse', 'overdrive_glow']),
});

export const createRobotSchema = z.object({
  name: z.string().trim().min(2).max(40),
  description: z.string().trim().max(300).optional().default(''),
  chassisType: z.string().trim().min(1).max(64).default('body_basic'),
  components: z.array(placedComponentSchema).max(24).default([]),
  appearance: robotAppearanceSchema.optional(),
  program: z
    .object({
      workspaceJson: workspaceJsonSchema,
      compiled: compiledRobotProgramSchema,
      updatedAt: z.string().max(64).optional(),
    })
    .optional(),
  isPublished: z.boolean().optional().default(false),
});

export const updateRobotSchema = createRobotSchema.partial();

export const submitChallengeSchema = z.object({
  robotId: z.string().trim().min(1).max(64),
  challengeId: z.string().trim().min(1).max(64),
  completed: z.boolean(),
  timeSec: z.number().finite().min(0).max(3600),
  distancePx: z.number().finite().min(0).max(500000),
  collisions: z.number().int().min(0).max(10000),
  batteryUsedPct: z.number().finite().min(0).max(100),
  efficiencyScore: z.number().finite().min(0).max(100),
});

export const submitBattleSchema = z.object({
  mode: z.enum(['last_standing', 'sumo', 'king_of_arena', 'capture_flag']),
  playerRobotId: z.string().trim().min(1).max(64),
  opponentName: z.string().trim().min(1).max(64),
  isMultiplayer: z.boolean().default(false),
  roomId: z.string().trim().max(32).optional(),
  winner: z.enum(['player', 'opponent', 'draw']),
  playerScore: z.number().finite().min(0).max(100000),
  opponentScore: z.number().finite().min(0).max(100000),
  playerHealthRemaining: z.number().finite().min(0).max(100),
  durationSec: z.number().finite().min(0).max(600),
  logs: z.array(z.string().max(240)).max(200).default([]),
});

export const submitStoryResultSchema = z.object({
  level: z.number().int().min(1).max(11),
  robotId: z.string().trim().min(1).max(64),
  winner: z.enum(['player', 'opponent', 'draw']),
  playerScore: z.number().finite().min(0).max(100000),
  opponentScore: z.number().finite().min(0).max(100000),
  playerHealthRemaining: z.number().finite().min(0).max(100),
  durationSec: z.number().finite().min(0).max(600),
  controlMode: z.enum(['manual', 'autonomous']).optional(),
  logs: z.array(z.string().max(240)).max(200).default([]),
});

export const assistantRequestSchema = z.object({
  prompt: z.string().trim().min(1, 'Prompt is required').max(2000),
  robotId: z.string().trim().max(64).optional(),
});

export const nlToBlocksRequestSchema = z.object({
  prompt: z.string().trim().min(1, 'Prompt is required').max(2000),
  robotId: z.string().trim().max(64).optional(),
});

export const analyzeStudioSchema = z.object({
  code: z.string().min(1, 'Code text is required').max(20000),
  warnings: z.array(z.string().max(300)).max(50).optional().default([]),
  robotId: z.string().trim().max(64).optional(),
});

export const analyzeBattleSchema = z.object({
  winner: z.enum(['player', 'opponent', 'draw']).optional().default('draw'),
  mode: z.enum(['last_standing', 'sumo', 'king_of_arena', 'capture_flag']).optional().default('last_standing'),
  environment: z.string().trim().max(64).optional(),
  playerScore: z.number().finite().min(0).max(100000).optional().default(0),
  opponentScore: z.number().finite().min(0).max(100000).optional().default(0),
  opponentName: z.string().trim().max(64).optional().default('Rival'),
  telemetry: z
    .record(z.string().max(64), z.number().finite().min(-1_000_000).max(1_000_000))
    .refine((t) => Object.keys(t).length <= 32, 'Too many telemetry fields')
    .optional(),
  robotId: z.string().trim().max(64).optional(),
});

export const createBillingOrderSchema = z.object({
  productType: z.enum(['support', 'apex_parts']),
  amountInr: z.number().finite().int().min(49).max(500000).optional(),
  supporterName: z.string().trim().max(80).optional(),
  supporterEmail: z.string().trim().email().max(120).optional().or(z.literal('')),
  supporterMessage: z.string().trim().max(300).optional(),
});

export const verifyBillingOrderSchema = z.object({
  razorpay_order_id: z.string().trim().min(1).max(128),
  razorpay_payment_id: z.string().trim().min(1).max(128),
  razorpay_signature: z.string().trim().min(1).max(256),
});

export const createSubscriptionSchema = z.object({
  planId: z.enum(['pro_monthly', 'pro_yearly']),
});

export const verifySubscriptionSchema = z.object({
  razorpay_subscription_id: z.string().trim().min(1).max(128),
  razorpay_payment_id: z.string().trim().min(1).max(128),
  razorpay_signature: z.string().trim().min(1).max(256),
});

export const cancelSubscriptionSchema = z.object({
  razorpaySubscriptionId: z.string().trim().min(1).max(128).optional(),
  cancelAtCycleEnd: z.boolean().optional().default(true),
});
