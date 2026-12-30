import {
  ArenaEnvironmentId,
  ArenaLayoutPreset,
  BattleMode,
  CompiledRobotProgram,
  EnvBreakableBarrierSnapshot,
  EnvPressurePlateSnapshot,
  MpRoomSnapshot,
  PlacedComponent,
  RobotAppearance,
  RobotDesign,
} from '../types';
import {
  ARENA_CENTER_X,
  ARENA_CENTER_Y,
  ARENA_HEIGHT,
  ARENA_SUDDEN_DEATH_SEC,
  ARENA_TIME_LIMIT_SEC,
  ARENA_WALL_MARGIN,
  ARENA_WIDTH,
  ArenaPillarSpec,
  BOT_COLLISION_RADIUS,
  CRATE_SPAWN_BOUNDS,
  CTF_CAPTURE_X_MAX,
  CTF_CAPTURE_X_MIN,
  getArenaLayoutGeometry,
  getEnvBreakableBarriers,
  getEnvCargoPods,
  getEnvMagnetPylons,
  getEnvPressurePlates,
  getSpawnsForMode,
  KING_ZONE_RADIUS,
  LAST_STANDING_SD_SHRINK_PER_SEC,
  normalizeArenaEnvironment,
  SUMO_INITIAL_RADIUS,
  SUMO_MIN_RADIUS,
  SUMO_SHRINK_PER_SEC,
} from '../constants/arena';
import { AbilitySpec, resolveRobotAbility, resolveRobotLoadout, resolveRobotPassives, RobotPassives, WeaponSpec } from './battleHelpers';
import {
  clampAngleDelta,
  integrateBotKinematics,
  relativeBearingDeg,
  resolveBotToBotCollision,
  segmentBlockedByPillar,
  stepPressurePlates,
} from './battlePhysics';
import { SafeRobotInterpreter, SensorSnapshot } from './robotInterpreter';

export const MP_BATTLE_XP = { win: 260, draw: 90, loss: 40 } as const;

const MAX_ROOM_LOGS = 80;
const MAX_MANUAL_TURN_BUDGET_DEG = 45;
let nextMpProjId = 1;

function distPointToSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const abx = bx - ax;
  const aby = by - ay;
  const lenSq = abx * abx + aby * aby;
  if (lenSq <= 1e-6) return Math.hypot(px - ax, py - ay);
  const t = Math.max(0, Math.min(1, ((px - ax) * abx + (py - ay) * aby) / lenSq));
  return Math.hypot(px - (ax + t * abx), py - (ay + t * aby));
}
const KINETIC_SHRED_COOLDOWN_SEC = 0.3;
const KINETIC_SHRED_DAMAGE = 3.3; // 11.0 DPS (tamed from 17.5 DPS)

function appendRoomLog(room: MpRoomState, msg: string): void {
  room.logs.push(msg);
  if (room.logs.length > MAX_ROOM_LOGS) {
    room.logs.splice(0, room.logs.length - MAX_ROOM_LOGS);
  }
}

function clampStat(val: unknown, fallback: number, min: number, max: number): number {
  const n = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

export interface MpProjectileState {
  id?: number;
  ownerIndex: 0 | 1;
  x: number;
  y: number;
  vx: number;
  vy: number;
  damage: number;
  kind?: 'plasma' | 'missile' | 'flak' | 'mortar' | 'vulcan' | 'harpoon';
  knockbackMult?: number;
  armorPiercePct?: number;
  shieldBreakMult?: number;
  isHoming?: boolean;
  splashRadius?: number;
  ignoresPillars?: boolean;
  arcHeight?: number;
  maxLifeSec?: number;
  landX?: number;
  landY?: number;
  pullTarget?: boolean;
  burnOnHitSec?: number;
  frostOnHitSec?: number;
  label?: string;
  lifeSec: number;
}

export interface MpPlayerState {
  connectionId: string;
  userId: string;
  username: string;
  robotId: string;
  robotName: string;
  chassisType: string;
  components: PlacedComponent[];
  appearance?: RobotAppearance;
  controlMode: 'manual' | 'autonomous';
  speedStat: number;
  accelStat: number;
  durabilityStat: number;
  stabilityStat: number;
  weightStat: number;
  maxEnergy: number;
  sensorRange: number;
  hasFrontArmor: boolean;
  ability: AbilitySpec;
  weapon: WeaponSpec;
  secondaryWeapon: WeaponSpec | null;
  abilityCooldownSec: number;
  abilityActiveSec: number;
  strikeCooldownSec: number;
  secondaryStrikeCooldownSec: number;
  contactSawCooldownSec: number;
  sawCooldownSec: number;
  flipperCooldownSec: number;
  wallSlamCooldownSec: number;
  burnSec: number;
  empSlowSec: number;
  frostSlowSec: number;
  lastDamagedSec: number;
  passives: RobotPassives;
  energyRegenMult: number;
  solarEnergyPerSec: number;
  strafeMult: number;
  boostSpeedMult: number;
  wallSlamMult: number;
  knockbackLockSec: number;
  parryWindowSec: number;
  overchargeSec: number;
  pulverizerCooldownSec: number;
  angularVel: number;
  brownout: boolean;
  boosting: boolean;
  hasFlag: boolean;
  compiledProgram: CompiledRobotProgram;
  interpreter?: SafeRobotInterpreter;
  ready: boolean;
  rematchRequested: boolean;
  disconnected: boolean;
  x: number;
  y: number;
  angle: number;
  vx: number;
  vy: number;
  hp: number;
  energy: number;
  score: number;
  damageDealt: number;
  damageTaken: number;
  energySpent?: number;
  collisions: number;
  abilitiesUsed: number;
  peakSpeed: number;
  lastInputSeq: number;
  turnBudgetRemaining?: number;
  inputThrottle: number;
  inputTurn: number;
  inputStrafe: number;
  inputBoost: boolean;
}

export interface MpRoomState {
  roomId: string;
  mode: BattleMode;
  layout: ArenaLayoutPreset;
  environment: ArenaEnvironmentId;
  status: 'lobby' | 'countdown' | 'running' | 'finished';
  countdownSec: number;
  players: MpPlayerState[];
  spectators: { connectionId: string; username: string }[];
  projectiles: MpProjectileState[];
  repairCrate: { x: number; y: number; kind?: 'repair' | 'overcharge' } | null;
  nextCrateKind?: 'repair' | 'overcharge';
  nextCrateTimer: number;
  pulverizersState?: Record<string, { armingSec: number; cooldownSec: number }>;
  envBarriers?: EnvBreakableBarrierSnapshot[];
  envPlates?: EnvPressurePlateSnapshot[];
  elapsedSec: number;
  sumoRadius: number;
  flagPos: { x: number; y: number };
  suddenDeath: boolean;
  collisionCooldown: number;
  winnerIndex?: number;
  forfeitReason?: string;
  logs: string[];
}

export interface MpMatchEvent {
  type: string;
  x: number;
  y: number;
  x2?: number;
  y2?: number;
  angle?: number;
  abilityType?: string;
  label?: string;
  color?: number;
  p1Dmg?: number;
  p2Dmg?: number;
}

export interface MpPlayerBuildInput {
  connectionId: string;
  userId: string;
  username: string;
  robotId: string;
  robotName: string;
  controlMode?: 'manual' | 'autonomous';
  speed?: number;
  durability?: number;
  stability?: number;
}

const FALLBACK_PROGRAM: CompiledRobotProgram = {
  version: 1,
  onStart: [{ id: 'f', type: 'FOREVER', body: [{ id: 'm', type: 'MOVE_FORWARD', speed: 80 }] }],
  onObstacle: [],
  onLowBattery: [],
  variables: [],
  blockCount: 2,
};

function buildRobotCombatProfile(dbRobot: RobotDesign | null) {
  const chassisType = dbRobot?.chassisType || 'body_basic';
  const components = dbRobot?.components || [];
  const ability = resolveRobotAbility(chassisType, components);
  const loadout = resolveRobotLoadout(chassisType, components);
  const passives = resolveRobotPassives(components, chassisType);
  const applyRange = (w: WeaponSpec): WeaponSpec =>
    passives.weaponRangeMult !== 1.0 ? { ...w, rangePx: Math.round(w.rangePx * passives.weaponRangeMult) } : w;
  return {
    chassisType,
    components,
    appearance: dbRobot?.appearance,
    speedStat: clampStat(dbRobot?.stats?.speed, 50, 5, 100),
    accelStat: clampStat(dbRobot?.stats?.acceleration ?? dbRobot?.stats?.speed, 50, 5, 100),
    durabilityStat: clampStat(dbRobot?.stats?.durability, 50, 0, 100),
    stabilityStat: clampStat(dbRobot?.stats?.stability, 50, 0, 100),
    weightStat: clampStat(dbRobot?.stats?.weight, 15, 5, 180),
    maxEnergy: clampStat(dbRobot?.stats?.batteryCapacity, 180, 100, 1000),
    sensorRange: clampStat(dbRobot?.stats?.sensorRange, 140, 40, 450),
    hasFrontArmor: components.some(
      (c) =>
        c.componentId === 'add_armor_plate' ||
        c.componentId === 'sensor_touch' ||
        c.componentId === 'add_plasma_shield' ||
        c.componentId === 'add_hydraulic_ram' ||
        c.componentId === 'add_reactive_thorns'
    ),
    ability,
    weapon: applyRange(loadout.primary),
    secondaryWeapon: loadout.secondary ? applyRange(loadout.secondary) : null,
    passives,
    energyRegenMult: passives.energyRegenMult,
    solarEnergyPerSec: passives.solarEnergyPerSec,
    strafeMult: passives.strafeMult,
    boostSpeedMult: passives.boostSpeedMult,
    wallSlamMult: passives.wallSlamMult,
    compiledProgram: dbRobot?.program?.compiled || FALLBACK_PROGRAM,
  };
}

export function createMpPlayerState(
  input: MpPlayerBuildInput,
  dbRobot: RobotDesign | null,
  slotIndex: 0 | 1,
  mode: BattleMode = 'last_standing'
): MpPlayerState {
  const profile = buildRobotCombatProfile(dbRobot);
  const spawns = getSpawnsForMode(mode);
  const spawn = slotIndex === 0 ? spawns.p1 : spawns.p2;

  return {
    connectionId: input.connectionId,
    userId: input.userId,
    username: input.username,
    robotId: input.robotId,
    robotName: dbRobot?.name || input.robotName,
    ...profile,
    controlMode: input.controlMode === 'autonomous' ? 'autonomous' : 'manual',
    abilityCooldownSec: 0,
    abilityActiveSec: 0,
    strikeCooldownSec: 0,
    secondaryStrikeCooldownSec: 0,
    contactSawCooldownSec: 0,
    sawCooldownSec: 0,
    flipperCooldownSec: 0,
    wallSlamCooldownSec: 0,
    burnSec: 0,
    empSlowSec: 0,
    frostSlowSec: 0,
    lastDamagedSec: 10,
    knockbackLockSec: 0,
    parryWindowSec: 0,
    overchargeSec: 0,
    pulverizerCooldownSec: 0,
    angularVel: 0,
    brownout: false,
    boosting: false,
    hasFlag: false,
    ready: false,
    rematchRequested: false,
    disconnected: false,
    x: spawn.x,
    y: spawn.y,
    angle: spawn.angle,
    vx: 0,
    vy: 0,
    hp: 100,
    energy: 100,
    score: 0,
    damageDealt: 0,
    damageTaken: 0,
    energySpent: 0,
    collisions: 0,
    abilitiesUsed: 0,
    peakSpeed: 0,
    lastInputSeq: 0,
    turnBudgetRemaining: MAX_MANUAL_TURN_BUDGET_DEG,
    inputThrottle: 0,
    inputTurn: 0,
    inputStrafe: 0,
    inputBoost: false,
  };
}

function buildInitialEnvBarriers(
  env: ArenaEnvironmentId,
  mode: BattleMode,
  layout: ArenaLayoutPreset
): EnvBreakableBarrierSnapshot[] {
  return getEnvBreakableBarriers(env, mode, layout).map((b) => ({
    id: b.id,
    x: b.x,
    y: b.y,
    r: b.r,
    hp: b.maxHp,
    maxHp: b.maxHp,
    kind: b.kind,
  }));
}

function buildInitialEnvPlates(env: ArenaEnvironmentId, mode: BattleMode): EnvPressurePlateSnapshot[] {
  return getEnvPressurePlates(env, mode).map((p) => ({
    id: p.id,
    x: p.x,
    y: p.y,
    r: p.r,
    armingSec: 0,
    cooldownSec: 0,
  }));
}

export function createMpRoomState(
  roomId: string,
  mode: BattleMode,
  initialPlayers: MpPlayerState[],
  layout: ArenaLayoutPreset = 'standard',
  environment: ArenaEnvironmentId = 'battlebox'
): MpRoomState {
  const m = mode || 'last_standing';
  const l = layout || 'standard';
  const env = normalizeArenaEnvironment(environment);
  const spawns = getSpawnsForMode(m);
  initialPlayers.forEach((pl, idx) => {
    const sp = idx === 0 ? spawns.p1 : spawns.p2;
    pl.x = sp.x;
    pl.y = sp.y;
    pl.angle = sp.angle;
  });
  return {
    roomId,
    mode: m,
    layout: l,
    environment: env,
    status: 'lobby',
    countdownSec: 0,
    players: initialPlayers,
    spectators: [],
    projectiles: [],
    repairCrate: null,
    nextCrateKind: 'repair',
    nextCrateTimer: 10,
    pulverizersState: {},
    envBarriers: buildInitialEnvBarriers(env, m, l),
    envPlates: buildInitialEnvPlates(env, m),
    elapsedSec: 0,
    sumoRadius: SUMO_INITIAL_RADIUS,
    flagPos: { x: ARENA_CENTER_X, y: ARENA_CENTER_Y },
    suddenDeath: false,
    collisionCooldown: 0,
    logs: [],
  };
}

export function updateMpPlayerRobot(
  room: MpRoomState,
  userId: string,
  dbRobot: RobotDesign | null,
  fallbackId: string,
  fallbackName: string
): MpPlayerState | null {
  if (room.status !== 'lobby') return null;
  const p = room.players.find((pl) => pl.userId === userId);
  if (!p) return null;
  const profile = buildRobotCombatProfile(dbRobot);
  p.robotId = dbRobot?.id || fallbackId;
  p.robotName = dbRobot?.name || fallbackName || 'DoomBot';
  Object.assign(p, profile);
  p.ready = false;
  return p;
}

export function updateMpRoomSettings(
  room: MpRoomState,
  settings: { mode?: BattleMode; layout?: ArenaLayoutPreset; environment?: ArenaEnvironmentId }
): void {
  if (room.status !== 'lobby') return;
  let modeChanged = false;
  if (settings.mode && ['last_standing', 'sumo', 'king_of_arena', 'capture_flag'].includes(settings.mode)) {
    modeChanged = settings.mode !== room.mode;
    room.mode = settings.mode;
  }
  if (settings.layout && ['standard', 'open_pit', 'hazard_cross'].includes(settings.layout)) {
    room.layout = settings.layout;
  }
  if (settings.environment) {
    room.environment = normalizeArenaEnvironment(settings.environment);
  }
  if (modeChanged) {
    const spawns = getSpawnsForMode(room.mode);
    room.players.forEach((p, idx) => {
      const sp = idx === 0 ? spawns.p1 : spawns.p2;
      p.x = sp.x;
      p.y = sp.y;
      p.angle = sp.angle;
    });
  }
  room.envBarriers = buildInitialEnvBarriers(room.environment || 'battlebox', room.mode, room.layout || 'standard');
  room.envPlates = buildInitialEnvPlates(room.environment || 'battlebox', room.mode);
  room.players.forEach((p) => {
    p.ready = false;
  });
}

export function restoreMpRoomInterpreters(room: MpRoomState): void {
  if (!room.layout) room.layout = 'standard';
  room.environment = normalizeArenaEnvironment(room.environment);
  if (!room.pulverizersState) room.pulverizersState = {};
  if (!room.envBarriers) room.envBarriers = buildInitialEnvBarriers(room.environment, room.mode, room.layout);
  if (!room.envPlates) room.envPlates = buildInitialEnvPlates(room.environment, room.mode);
  for (const p of room.players) {
    if (typeof p.peakSpeed !== 'number') p.peakSpeed = 0;
    if (typeof p.lastInputSeq !== 'number') p.lastInputSeq = 0;
    if (typeof p.energySpent !== 'number') p.energySpent = 0;
    if (typeof p.turnBudgetRemaining !== 'number') p.turnBudgetRemaining = MAX_MANUAL_TURN_BUDGET_DEG;
    if (!p.interpreter) {
      p.interpreter = new SafeRobotInterpreter(p.compiledProgram || FALLBACK_PROGRAM);
    }
  }
}

export function resetPlayerForMatch(p: MpPlayerState, slotIndex: 0 | 1, mode: BattleMode = 'last_standing'): void {
  const spawns = getSpawnsForMode(mode);
  const spawn = slotIndex === 0 ? spawns.p1 : spawns.p2;
  p.x = spawn.x;
  p.y = spawn.y;
  p.angle = spawn.angle;
  p.vx = 0;
  p.vy = 0;
  p.hp = 100;
  p.energy = 100;
  p.score = 0;
  p.damageDealt = 0;
  p.damageTaken = 0;
  p.energySpent = 0;
  p.collisions = 0;
  p.abilitiesUsed = 0;
  p.peakSpeed = 0;
  p.lastInputSeq = 0;
  p.turnBudgetRemaining = MAX_MANUAL_TURN_BUDGET_DEG;
  p.hasFlag = false;
  p.abilityCooldownSec = 0;
  p.abilityActiveSec = 0;
  p.strikeCooldownSec = 0;
  p.secondaryStrikeCooldownSec = 0;
  p.contactSawCooldownSec = 0;
  p.sawCooldownSec = 0;
  p.flipperCooldownSec = 0;
  p.wallSlamCooldownSec = 0;
  p.burnSec = 0;
  p.empSlowSec = 0;
  p.frostSlowSec = 0;
  p.lastDamagedSec = 10;
  p.knockbackLockSec = 0;
  p.parryWindowSec = 0;
  p.overchargeSec = 0;
  p.pulverizerCooldownSec = 0;
  p.angularVel = 0;
  p.brownout = false;
  p.boosting = false;
  p.inputThrottle = 0;
  p.inputTurn = 0;
  p.inputStrafe = 0;
  p.inputBoost = false;
  p.rematchRequested = false;
  p.interpreter = new SafeRobotInterpreter(p.compiledProgram || FALLBACK_PROGRAM);
}

/**
 * Reset all room state cleanly for a rematch, including projectiles, crates, logs, and cooldowns.
 */
export function resetRoomForRematch(room: MpRoomState): void {
  room.status = 'lobby';
  room.countdownSec = 0;
  room.elapsedSec = 0;
  room.sumoRadius = SUMO_INITIAL_RADIUS;
  room.flagPos = { x: ARENA_CENTER_X, y: ARENA_CENTER_Y };
  room.suddenDeath = false;
  room.projectiles = [];
  room.repairCrate = null;
  room.nextCrateKind = 'repair';
  room.nextCrateTimer = 10;
  room.pulverizersState = {};
  room.environment = normalizeArenaEnvironment(room.environment);
  room.envBarriers = buildInitialEnvBarriers(room.environment, room.mode, room.layout || 'standard');
  room.envPlates = buildInitialEnvPlates(room.environment, room.mode);
  room.collisionCooldown = 0;
  room.winnerIndex = undefined;
  room.forfeitReason = undefined;
  room.logs = [];
  room.players.forEach((pl, idx) => {
    resetPlayerForMatch(pl, idx === 0 ? 0 : 1, room.mode);
    pl.ready = false;
    pl.rematchRequested = false;
  });
}

export function sanitizeMpRoom(room: MpRoomState, includeStatic = true): MpRoomSnapshot {
  return {
    roomId: room.roomId,
    mode: room.mode,
    layout: room.layout || 'standard',
    environment: normalizeArenaEnvironment(room.environment),
    status: room.status,
    countdownSec: room.countdownSec,
    elapsedSec: Number(room.elapsedSec.toFixed(2)),
    timeLimitSec: ARENA_TIME_LIMIT_SEC,
    sumoRadius: Math.round(room.sumoRadius),
    flagPos: { x: Math.round(room.flagPos.x), y: Math.round(room.flagPos.y) },
    suddenDeath: room.suddenDeath,
    spectatorCount: room.spectators.length,
    repairCrate: room.repairCrate
      ? { x: Math.round(room.repairCrate.x), y: Math.round(room.repairCrate.y), kind: room.repairCrate.kind || 'repair' }
      : null,
    projectiles: room.projectiles.map((pr) => {
      const z =
        pr.arcHeight && pr.maxLifeSec
          ? Number(
              (0.36 + Math.sin(Math.PI * Math.max(0, Math.min(1, 1 - pr.lifeSec / pr.maxLifeSec))) * pr.arcHeight).toFixed(2)
            )
          : undefined;
      return {
        id: pr.id,
        x: Math.round(pr.x),
        y: Math.round(pr.y),
        ...(z !== undefined ? { z } : {}),
        angle: Math.round((Math.atan2(pr.vy, pr.vx) * 180) / Math.PI),
        kind: pr.kind || (pr.isHoming ? 'missile' : 'plasma'),
        ...(pr.landX !== undefined ? { landX: Math.round(pr.landX) } : {}),
        ...(pr.landY !== undefined ? { landY: Math.round(pr.landY) } : {}),
      };
    }),
    envBarriers: room.envBarriers?.map((b) => ({ ...b })),
    envPlates: room.envPlates?.map((pl) => ({ ...pl })),
    logs: room.logs.slice(-10),
    winnerIndex: room.winnerIndex,
    forfeitReason: room.forfeitReason,
    players: room.players.map((p) => ({
      userId: p.userId,
      username: p.username,
      robotId: p.robotId,
      robotName: p.robotName,
      ...(includeStatic
        ? {
            chassisType: p.chassisType,
            components: p.components,
            appearance: p.appearance,
            abilityType: p.ability.type,
            abilityLabel: p.ability.label,
            weaponType: p.weapon.type,
            weaponLabel: p.weapon.label,
            abilityMaxCooldownSec: p.ability.cooldownSec,
            strikeMaxCooldownSec: p.weapon.cooldownSec,
            secondaryWeaponType: p.secondaryWeapon?.type,
            secondaryWeaponLabel: p.secondaryWeapon?.label,
            secondaryStrikeMaxCooldownSec: p.secondaryWeapon?.cooldownSec,
          }
        : {}),
      controlMode: p.controlMode,
      abilityCooldownSec: Number(p.abilityCooldownSec.toFixed(1)),
      abilityActive: p.abilityActiveSec > 0,
      strikeCooldownSec: Number(p.strikeCooldownSec.toFixed(1)),
      secondaryStrikeCooldownSec: Number(p.secondaryStrikeCooldownSec.toFixed(1)),
      boosting: p.boosting,
      throttle: p.inputThrottle,
      empSlowed: p.empSlowSec > 0,
      frostSlowed: p.frostSlowSec > 0,
      burning: p.burnSec > 0,
      overcharged: p.overchargeSec > 0,
      brownout: p.brownout,
      hasFlag: p.hasFlag,
      ready: p.ready,
      rematchRequested: p.rematchRequested,
      disconnected: p.disconnected,
      x: Math.round(p.x),
      y: Math.round(p.y),
      angle: Math.round(p.angle),
      hp: Math.round(p.hp),
      energy: Math.round(p.energy),
      score: Math.round(p.score),
      damageDealt: Math.round(p.damageDealt),
      damageTaken: Math.round(p.damageTaken),
      collisions: p.collisions,
      abilitiesUsed: p.abilitiesUsed,
      peakSpeed: Math.round(p.peakSpeed || 0),
      energyEfficiency: (() => {
        const spent = Math.max(0, p.energySpent || 0);
        const dmgEff = spent > 0 ? Math.min(100, (p.damageDealt / spent) * 45) : 50;
        return Math.round(Math.min(100, Math.max(0, p.energy * 0.5 + dmgEff * 0.5)));
      })(),
      lastInputSeq: p.lastInputSeq || 0,
    })),
  };
}

export interface MpTickPlayer {
  u: string; // userId
  x: number;
  y: number;
  a: number; // angle
  hp: number;
  en: number; // energy
  sc: number; // score
  th: number; // throttle
  b: boolean; // boosting
  ac: boolean; // abilityActive
  acd: number; // abilityCooldownSec
  scd: number; // strikeCooldownSec
  s2cd: number; // secondaryStrikeCooldownSec
  dd: number; // damageDealt
  dt: number; // damageTaken
  cl: number; // collisions
  au: number; // abilitiesUsed
  ps: number; // peakSpeed
  seq: number; // lastInputSeq
  f?: number; // bitmask flags: 1=emp, 2=frost, 4=burn, 8=overcharge, 16=brownout, 32=hasFlag, 64=disconnected
}

export interface MpTickPacket {
  t: number; // elapsedSec
  sd?: 1; // suddenDeath
  sr?: number; // sumoRadius (sumo only)
  fp?: [number, number]; // flagPos (capture_flag only)
  rc?: { x: number; y: number; k: string }; // repairCrate
  pr?: MpRoomSnapshot['projectiles']; // projectiles (only when non-empty)
  eb?: MpRoomSnapshot['envBarriers']; // envBarriers
  ep?: MpRoomSnapshot['envPlates']; // envPlates
  p: MpTickPlayer[];
}

export function createMpTickPacket(room: MpRoomState): MpTickPacket {
  const pkt: MpTickPacket = {
    t: Number(room.elapsedSec.toFixed(2)),
    p: room.players.map((p) => {
      let flags = 0;
      if (p.empSlowSec > 0) flags |= 1;
      if (p.frostSlowSec > 0) flags |= 2;
      if (p.burnSec > 0) flags |= 4;
      if (p.overchargeSec > 0) flags |= 8;
      if (p.brownout) flags |= 16;
      if (p.hasFlag) flags |= 32;
      if (p.disconnected) flags |= 64;
      return {
        u: p.userId,
        x: Math.round(p.x),
        y: Math.round(p.y),
        a: Math.round(p.angle),
        hp: Math.round(p.hp),
        en: Math.round(p.energy),
        sc: Math.round(p.score),
        th: p.inputThrottle,
        b: p.boosting,
        ac: p.abilityActiveSec > 0,
        acd: Number(p.abilityCooldownSec.toFixed(1)),
        scd: Number(p.strikeCooldownSec.toFixed(1)),
        s2cd: Number(p.secondaryStrikeCooldownSec.toFixed(1)),
        dd: Math.round(p.damageDealt),
        dt: Math.round(p.damageTaken),
        cl: p.collisions,
        au: p.abilitiesUsed,
        ps: Math.round(p.peakSpeed || 0),
        seq: p.lastInputSeq || 0,
        ...(flags ? { f: flags } : {}),
      };
    }),
  };
  if (room.suddenDeath) pkt.sd = 1;
  if (room.mode === 'sumo') pkt.sr = Math.round(room.sumoRadius);
  if (room.mode === 'capture_flag') pkt.fp = [Math.round(room.flagPos.x), Math.round(room.flagPos.y)];
  if (room.repairCrate) {
    pkt.rc = {
      x: Math.round(room.repairCrate.x),
      y: Math.round(room.repairCrate.y),
      k: room.repairCrate.kind || 'repair',
    };
  }
  if (room.projectiles.length > 0) {
    pkt.pr = room.projectiles.map((pr) => {
      const z =
        pr.arcHeight && pr.maxLifeSec
          ? Number(
              (0.36 + Math.sin(Math.PI * Math.max(0, Math.min(1, 1 - pr.lifeSec / pr.maxLifeSec))) * pr.arcHeight).toFixed(2)
            )
          : undefined;
      return {
        id: pr.id,
        x: Math.round(pr.x),
        y: Math.round(pr.y),
        ...(z !== undefined ? { z } : {}),
        angle: Math.round((Math.atan2(pr.vy, pr.vx) * 180) / Math.PI),
        kind: pr.kind || (pr.isHoming ? 'missile' : 'plasma'),
        ...(pr.landX !== undefined ? { landX: Math.round(pr.landX) } : {}),
        ...(pr.landY !== undefined ? { landY: Math.round(pr.landY) } : {}),
      };
    });
  }
  if (room.envBarriers && room.envBarriers.length > 0) pkt.eb = room.envBarriers.map((b) => ({ ...b }));
  if (room.envPlates && room.envPlates.length > 0) pkt.ep = room.envPlates.map((pl) => ({ ...pl }));
  return pkt;
}

function applyManualAimWithBudget(p: MpPlayerState, aimAngle: number, maxPerCallDeg: number): void {
  const budget = Math.max(0, p.turnBudgetRemaining ?? MAX_MANUAL_TURN_BUDGET_DEG);
  if (budget <= 0) return;
  const stepCap = Math.min(budget, maxPerCallDeg);
  const before = p.angle;
  const after = clampAngleDelta(before, aimAngle, stepCap);
  let consumed = (after - before) % 360;
  if (consumed > 180) consumed -= 360;
  if (consumed < -180) consumed += 360;
  p.angle = after;
  p.turnBudgetRemaining = Math.max(0, budget - Math.abs(consumed));
}

export function applyMpPlayerInput(
  room: MpRoomState,
  userId: string,
  payload: { throttle: number; turn: number; strafe?: number; boost?: boolean; aimAngle?: number; seq?: number }
): void {
  if (room.status !== 'running') return;
  const p = room.players.find((pl) => pl.userId === userId);
  if (!p || p.controlMode !== 'manual' || p.hp <= 0) return;
  p.inputThrottle = Math.max(-1, Math.min(1, Number(payload.throttle) || 0));
  p.inputTurn = Math.max(-1, Math.min(1, Number(payload.turn) || 0));
  p.inputStrafe = Math.max(-1, Math.min(1, Number(payload.strafe) || 0));
  p.inputBoost = Boolean(payload.boost);
  if (typeof payload.seq === 'number' && Number.isFinite(payload.seq) && payload.seq > (p.lastInputSeq || 0)) {
    p.lastInputSeq = Math.floor(payload.seq);
  }
  if (typeof payload.aimAngle === 'number' && Number.isFinite(payload.aimAngle)) {
    applyManualAimWithBudget(p, payload.aimAngle, 35);
  }
}

function buildBlockingObstacles(
  room: MpRoomState,
  pillars: ArenaPillarSpec[],
  cargoPods: { x: number; y: number; r: number }[],
  magPylons: { x: number; y: number; coreRadius: number }[]
): ArenaPillarSpec[] {
  const out: ArenaPillarSpec[] = [...pillars];
  if (room.envBarriers) {
    for (const bar of room.envBarriers) {
      if (bar.hp > 0) out.push({ x: bar.x, y: bar.y, r: bar.r });
    }
  }
  for (const pod of cargoPods) {
    out.push({ x: pod.x, y: pod.y, r: pod.r });
  }
  for (const mag of magPylons) {
    out.push({ x: mag.x, y: mag.y, r: mag.coreRadius });
  }
  return out;
}

function raycastDistance(
  originX: number,
  originY: number,
  angleDeg: number,
  maxDist: number,
  blockers: ArenaPillarSpec[],
  opp: MpPlayerState
): number {
  const rad = (angleDeg * Math.PI) / 180;
  const dx = Math.cos(rad);
  const dy = Math.sin(rad);
  let best = maxDist;

  // Arena bounds distance
  if (dx > 1e-4) best = Math.min(best, (ARENA_WIDTH - ARENA_WALL_MARGIN - originX) / dx);
  else if (dx < -1e-4) best = Math.min(best, (ARENA_WALL_MARGIN - originX) / dx);
  if (dy > 1e-4) best = Math.min(best, (ARENA_HEIGHT - ARENA_WALL_MARGIN - originY) / dy);
  else if (dy < -1e-4) best = Math.min(best, (ARENA_WALL_MARGIN - originY) / dy);

  const checkCircle = (cx: number, cy: number, r: number) => {
    const ocx = cx - originX;
    const ocy = cy - originY;
    const proj = ocx * dx + ocy * dy;
    if (proj < 0 || proj > best) return;
    const perpSq = ocx * ocx + ocy * ocy - proj * proj;
    const rr = r * r;
    if (perpSq <= rr) {
      const hitDist = Math.max(0, proj - Math.sqrt(Math.max(0, rr - perpSq)));
      if (hitDist < best) best = hitDist;
    }
  };

  for (const b of blockers) checkCircle(b.x, b.y, b.r + 6);
  if (opp.hp > 0) checkCircle(opp.x, opp.y, BOT_COLLISION_RADIUS);
  return Math.max(0, best);
}

function computeMpSensorSnapshot(
  room: MpRoomState,
  p: MpPlayerState,
  opp: MpPlayerState,
  blockers: ArenaPillarSpec[]
): SensorSnapshot {
  const maxRay = Math.max(240, p.sensorRange * 1.5);
  const distToEnemy = Math.hypot(opp.x - p.x, opp.y - p.y);
  const distFront = raycastDistance(p.x, p.y, p.angle, maxRay, blockers, opp);
  const distLeft = raycastDistance(p.x, p.y, p.angle - 35, maxRay, blockers, opp);
  const distRight = raycastDistance(p.x, p.y, p.angle + 35, maxRay, blockers, opp);
  const centerDist = Math.hypot(p.x - ARENA_CENTER_X, p.y - ARENA_CENTER_Y);

  let zoneDistancePx = 0;
  if (room.mode === 'sumo') {
    zoneDistancePx = Math.max(0, room.sumoRadius - centerDist);
  } else if (room.mode === 'king_of_arena') {
    zoneDistancePx = Math.max(0, centerDist - KING_ZONE_RADIUS);
  } else if (room.mode === 'capture_flag') {
    zoneDistancePx = Math.hypot(p.x - room.flagPos.x, p.y - room.flagPos.y);
  }

  return {
    distancePx: Math.min(distFront, distToEnemy),
    distanceLeftPx: distLeft,
    distanceRightPx: distRight,
    obstacleDetected: distFront < Math.min(p.sensorRange, 120) || distToEnemy < p.sensorRange,
    touchActivated: distFront < 58 || distToEnemy < 58,
    batteryPct: p.energy,
    enemyDistancePx: distToEnemy,
    enemyAngleDeg: relativeBearingDeg(p.x, p.y, p.angle, opp.x, opp.y),
    selfHpPct: p.hp,
    arenaCenterDistPx: centerDist,
    arenaCenterAngleDeg: relativeBearingDeg(p.x, p.y, p.angle, ARENA_CENTER_X, ARENA_CENTER_Y),
    arenaCenterX: ARENA_CENTER_X,
    arenaCenterY: ARENA_CENTER_Y,
    selfX: p.x,
    selfY: p.y,
    selfAngleDeg: p.angle,
    zoneDistancePx,
    abilityReady: p.abilityCooldownSec <= 0 && p.energy >= p.ability.energyCost,
  };
}

function findSafeCratePosition(
  blockers: ArenaPillarSpec[],
  rng: () => number
): { x: number; y: number } {
  const isClear = (x: number, y: number) =>
    blockers.every((obs) => Math.hypot(x - obs.x, y - obs.y) > obs.r + 36);

  for (let attempt = 0; attempt < 24; attempt++) {
    const x = CRATE_SPAWN_BOUNDS.minX + rng() * CRATE_SPAWN_BOUNDS.width;
    const y = CRATE_SPAWN_BOUNDS.minY + rng() * CRATE_SPAWN_BOUNDS.height;
    if (isClear(x, y)) return { x, y };
  }

  const fallbacks = [
    { x: ARENA_CENTER_X, y: ARENA_CENTER_Y },
    { x: ARENA_CENTER_X - 160, y: ARENA_CENTER_Y },
    { x: ARENA_CENTER_X + 160, y: ARENA_CENTER_Y },
    { x: ARENA_CENTER_X, y: ARENA_CENTER_Y - 120 },
    { x: ARENA_CENTER_X, y: ARENA_CENTER_Y + 120 },
  ];
  for (const pt of fallbacks) {
    if (isClear(pt.x, pt.y)) return pt;
  }
  return { x: ARENA_CENTER_X, y: ARENA_CENTER_Y };
}

function applyMpWeaponDamage(
  rawDamage: number,
  target: MpPlayerState,
  actor: MpPlayerState,
  armorPiercePct = 0,
  shieldBreakMult = 1,
  events?: MpMatchEvent[],
  isEnergyDamage = false
): number {
  if (target.ability.type === 'kinetic_brace' && target.parryWindowSec > 0) {
    const pushDx = actor.x - target.x;
    const pushDy = actor.y - target.y;
    const pDist = Math.max(1, Math.hypot(pushDx, pushDy));
    actor.vx = (pushDx / pDist) * 330;
    actor.vy = (pushDy / pDist) * 330;
    actor.knockbackLockSec = Math.max(actor.knockbackLockSec, 0.3);
    actor.angularVel += 180;
    target.energy = Math.min(100, target.energy + 25);
    target.score += 45;
    events?.push({
      type: 'collision',
      x: Math.round(target.x),
      y: Math.round(target.y),
      label: 'PARRIED!',
    });
    return 0;
  }

  const dist = Math.hypot(target.x - actor.x, target.y - actor.y);
  const hitBearing = Math.abs(relativeBearingDeg(target.x, target.y, target.angle, actor.x, actor.y));
  let dirMult = hitBearing > 115 ? 1.35 : hitBearing >= 60 ? 1.15 : 1.0;
  if (dirMult > 1.0 && actor.passives.critBonusMult > 1.0) dirMult *= actor.passives.critBonusMult;
  if (dist <= 180 && actor.passives.closeRangeDamageMult > 1.0) dirMult *= actor.passives.closeRangeDamageMult;

  const effectivePierce = Math.min(0.9, armorPiercePct + actor.passives.armorPierceBonus);
  const clampedDur = clampStat(target.durabilityStat, 50, 0, 100);
  const armorFactor = Math.max(0.45, 1 - clampedDur * 0.004 * (1 - effectivePierce));
  let dmg = rawDamage * dirMult * armorFactor;
  if (isEnergyDamage && target.passives.energyDamageTakenMult < 1.0) dmg *= target.passives.energyDamageTakenMult;
  if (target.ability.type === 'kinetic_brace' && target.abilityActiveSec > 0) {
    dmg *= Math.min(0.9, 0.5 * shieldBreakMult);
  }
  dmg = Math.max(4, dmg);
  target.hp = Math.max(0, target.hp - dmg);
  target.lastDamagedSec = 0;
  target.damageTaken += dmg;
  actor.damageDealt += dmg;
  actor.score += Math.round(dmg * 3);
  if (actor.passives.siphonEnergyPerHit > 0) {
    actor.energy = Math.min(100, actor.energy + actor.passives.siphonEnergyPerHit);
  }
  return dmg;
}

export function performMpAttack(
  room: MpRoomState,
  userId: string,
  options: { aimAngle?: number; secondary?: boolean } = {}
): { ok: boolean; events: MpMatchEvent[] } {
  const events: MpMatchEvent[] = [];
  if (room.status !== 'running' || room.players.length < 2) return { ok: false, events };
  const idx = room.players.findIndex((pl) => pl.userId === userId);
  if (idx === -1) return { ok: false, events };
  const actor = room.players[idx];
  const target = room.players[1 - idx];
  if (actor.hp <= 0 || target.hp <= 0) return { ok: false, events };

  if (typeof options.aimAngle === 'number' && Number.isFinite(options.aimAngle) && actor.controlMode === 'manual') {
    // Share the per-tick manual turn budget so clients cannot teleport-flip via rapid shot/input packets
    applyManualAimWithBudget(actor, options.aimAngle, MAX_MANUAL_TURN_BUDGET_DEG);
  }

  const isSecondary = Boolean(options.secondary);
  const wSpec = isSecondary && actor.secondaryWeapon ? actor.secondaryWeapon : actor.weapon;
  const cd = isSecondary ? actor.secondaryStrikeCooldownSec : actor.strikeCooldownSec;
  const effectiveCost = actor.overchargeSec > 0 ? 0 : wSpec.energyCost;
  if (cd > 0 || actor.energy < effectiveCost) return { ok: false, events };

  const coolFactor = (actor.overchargeSec > 0 ? 0.65 : 1.0) * actor.passives.cooldownMult;
  if (isSecondary && actor.secondaryWeapon) actor.secondaryStrikeCooldownSec = wSpec.cooldownSec * coolFactor;
  else actor.strikeCooldownSec = wSpec.cooldownSec * coolFactor;
  actor.energy = Math.max(0, actor.energy - effectiveCost);
  actor.energySpent = (actor.energySpent ?? 0) + effectiveCost;

  const rad = (actor.angle * Math.PI) / 180;
  const cosRad = Math.cos(rad);
  const sinRad = Math.sin(rad);
  const ownerIndex: 0 | 1 = idx === 0 ? 0 : 1;
  const envId = normalizeArenaEnvironment(room.environment);
  const { pillars } = getArenaLayoutGeometry(room.mode, room.layout || 'standard');
  const cargoPods = getEnvCargoPods(envId, room.mode, room.elapsedSec);
  const magPylons = getEnvMagnetPylons(envId, room.mode, room.layout || 'standard');
  const blockers = buildBlockingObstacles(room, pillars, cargoPods, magPylons);

  const preLungeVx = actor.vx;
  const preLungeVy = actor.vy;

  if (wSpec.recoilSpeed) {
    const massScale = 18 / Math.max(15, actor.weightStat);
    actor.vx -= cosRad * wSpec.recoilSpeed * massScale;
    actor.vy -= sinRad * wSpec.recoilSpeed * massScale;
  }

  if (wSpec.type === 'railgun_slug') {
    const startX = actor.x + cosRad * 28;
    const startY = actor.y + sinRad * 28;
    const rayEndX = actor.x + cosRad * wSpec.rangePx;
    const rayEndY = actor.y + sinRad * wSpec.rangePx;
    const los = segmentBlockedByPillar(startX, startY, rayEndX, rayEndY, blockers, 2);
    const maxBeamDist = Math.hypot(los.hitX - startX, los.hitY - startY);
    const relX = target.x - startX;
    const relY = target.y - startY;
    const proj = relX * cosRad + relY * sinRad;
    const perpDist = Math.abs(relX * -sinRad + relY * cosRad);
    const hitEnemy = proj >= 0 && proj <= maxBeamDist && perpDist <= BOT_COLLISION_RADIUS + 4;
    const endX = hitEnemy ? startX + cosRad * proj : los.hitX;
    const endY = hitEnemy ? startY + sinRad * proj : los.hitY;
    events.push({
      type: 'railgun',
      x: Math.round(startX),
      y: Math.round(startY),
      x2: Math.round(endX),
      y2: Math.round(endY),
      color: 0xe879f9,
    });
    if (hitEnemy) {
      const dmg = applyMpWeaponDamage(wSpec.baseDamage, target, actor, wSpec.armorPiercePct ?? 0.65, wSpec.shieldBreakMult ?? 1.5, events, true);
      if (dmg > 0) {
        target.vx += cosRad * 260 * wSpec.knockbackMult * target.passives.knockbackResist;
        target.vy += sinRad * 260 * wSpec.knockbackMult * target.passives.knockbackResist;
        target.knockbackLockSec = Math.max(target.knockbackLockSec, 0.18);
        events.push({ type: 'collision', x: Math.round(target.x), y: Math.round(target.y), label: `RAIL PIERCE -${Math.round(dmg)}` });
      }
    }
    return { ok: true, events };
  }

  if (wSpec.type === 'plasma_laser' || wSpec.type === 'missile_salvo') {
    const isMissile = wSpec.type === 'missile_salvo';
    const speed = isMissile ? 440 : 620;
    const label = isMissile ? 'MISSILE' : 'PLASMA';
    const perpX = -sinRad;
    const perpY = cosRad;
    const shots = isMissile
      ? [
          { aDeg: actor.angle - 12, latOffset: -7 },
          { aDeg: actor.angle + 12, latOffset: 7 },
        ]
      : [
          { aDeg: actor.angle, latOffset: -10 },
          { aDeg: actor.angle, latOffset: 10 },
        ];
    for (const shot of shots) {
      const bRad = (shot.aDeg * Math.PI) / 180;
      room.projectiles.push({
        id: nextMpProjId++,
        ownerIndex,
        x: actor.x + cosRad * 28 + perpX * shot.latOffset,
        y: actor.y + sinRad * 28 + perpY * shot.latOffset,
        vx: Math.cos(bRad) * speed,
        vy: Math.sin(bRad) * speed,
        damage: isMissile ? wSpec.baseDamage : Math.round(wSpec.baseDamage * 0.56),
        kind: isMissile ? 'missile' : 'plasma',
        knockbackMult: isMissile ? wSpec.knockbackMult : 0.35,
        armorPiercePct: wSpec.armorPiercePct ?? 0,
        shieldBreakMult: wSpec.shieldBreakMult ?? 1,
        isHoming: isMissile,
        splashRadius: isMissile ? 56 : undefined,
        label,
        lifeSec: isMissile ? 1.95 : 1.35,
      });
    }
    events.push({ type: 'laser', x: Math.round(actor.x + cosRad * 28), y: Math.round(actor.y + sinRad * 28) });
    return { ok: true, events };
  }

  if (wSpec.type === 'arc_emitter') {
    const startX = actor.x + cosRad * 28;
    const startY = actor.y + sinRad * 28;
    const dist = Math.hypot(target.x - actor.x, target.y - actor.y);
    const bearing = Math.abs(relativeBearingDeg(actor.x, actor.y, actor.angle, target.x, target.y));
    const los = segmentBlockedByPillar(startX, startY, target.x, target.y, blockers, 2);
    const hitArc = dist <= wSpec.rangePx && bearing <= 64 && !los.blocked;
    const endX = hitArc ? target.x : actor.x + cosRad * wSpec.rangePx;
    const endY = hitArc ? target.y : actor.y + sinRad * wSpec.rangePx;
    events.push({
      type: 'arc',
      x: Math.round(startX),
      y: Math.round(startY),
      x2: Math.round(endX),
      y2: Math.round(endY),
      color: 0x22d3ee,
    });
    if (hitArc) {
      const dmg = applyMpWeaponDamage(wSpec.baseDamage, target, actor, 0.25, wSpec.shieldBreakMult ?? 1.25, events, true);
      if (dmg > 0) {
        target.empSlowSec = Math.max(target.empSlowSec, 1.5);
        target.energy = Math.max(0, target.energy - 14);
        target.vx *= 0.35;
        target.vy *= 0.35;
        events.push({ type: 'collision', x: Math.round(target.x), y: Math.round(target.y), label: `ARC EMP -${Math.round(dmg)}` });
      }
    }
    return { ok: true, events };
  }

  if (wSpec.type === 'seismic_hammer') {
    events.push({
      type: 'hammer',
      x: Math.round(actor.x + cosRad * 30),
      y: Math.round(actor.y + sinRad * 30),
      label: 'SEISMIC SMASH',
    });
    const dx = target.x - actor.x;
    const dy = target.y - actor.y;
    const dist = Math.hypot(dx, dy);
    const los = segmentBlockedByPillar(actor.x, actor.y, target.x, target.y, blockers, 2);
    if (dist <= wSpec.rangePx && !los.blocked) {
      const signedBearing = relativeBearingDeg(actor.x, actor.y, actor.angle, target.x, target.y);
      const frontBonus = Math.abs(signedBearing) <= 55 ? 1.18 : 1;
      const dmg = applyMpWeaponDamage((wSpec.baseDamage + actor.weightStat * 0.22) * frontBonus, target, actor, 0.15, 1, events);
      if (dmg > 0) {
        const nx = dist > 0.01 ? dx / dist : 1;
        const ny = dist > 0.01 ? dy / dist : 0;
        const massScale = 22 / Math.max(14, target.weightStat);
        target.vx = nx * 360 * wSpec.knockbackMult * massScale;
        target.vy = ny * 360 * wSpec.knockbackMult * massScale;
        target.knockbackLockSec = 0.32;
        target.angularVel += (signedBearing === 0 ? 1 : Math.sign(signedBearing)) * 260;
        events.push({ type: 'collision', x: Math.round(target.x), y: Math.round(target.y), label: `SMASH -${Math.round(dmg)}` });
      }
    }
    return { ok: true, events };
  }

  if (wSpec.type === 'flame_sweep') {
    events.push({ type: 'flame', x: Math.round(actor.x), y: Math.round(actor.y), angle: Math.round(actor.angle) });
    const dist = Math.hypot(target.x - actor.x, target.y - actor.y);
    const bearing = Math.abs(relativeBearingDeg(actor.x, actor.y, actor.angle, target.x, target.y));
    if (dist <= wSpec.rangePx && bearing <= 55 && !segmentBlockedByPillar(actor.x, actor.y, target.x, target.y, blockers, 2).blocked) {
      const dmg = applyMpWeaponDamage(wSpec.baseDamage, target, actor, 0.2, 0.9, events, true);
      if (dmg > 0) {
        target.burnSec = 3.5;
        target.energy = Math.max(0, target.energy - 8);
        events.push({ type: 'collision', x: Math.round(target.x), y: Math.round(target.y), label: `BURN -${Math.round(dmg)}` });
      }
    }
    return { ok: true, events };
  }

  if (wSpec.type === 'cryo_beam') {
    const startX = actor.x + cosRad * 28;
    const startY = actor.y + sinRad * 28;
    const rayEndX = actor.x + cosRad * wSpec.rangePx;
    const rayEndY = actor.y + sinRad * wSpec.rangePx;
    const los = segmentBlockedByPillar(startX, startY, rayEndX, rayEndY, blockers, 2);
    const dist = Math.hypot(target.x - actor.x, target.y - actor.y);
    const bearing = Math.abs(relativeBearingDeg(actor.x, actor.y, actor.angle, target.x, target.y));
    const hitCryo = dist <= wSpec.rangePx && bearing <= 26 && !segmentBlockedByPillar(startX, startY, target.x, target.y, blockers, 2).blocked;
    const endX = hitCryo ? target.x : los.hitX;
    const endY = hitCryo ? target.y : los.hitY;
    events.push({ type: 'cryo', x: Math.round(startX), y: Math.round(startY), x2: Math.round(endX), y2: Math.round(endY), color: 0x7dd3fc });
    if (hitCryo) {
      const dmg = applyMpWeaponDamage(wSpec.baseDamage, target, actor, 0.25, wSpec.shieldBreakMult ?? 1.4, events, true);
      if (dmg > 0) {
        target.frostSlowSec = Math.max(target.frostSlowSec, 2.6);
        target.burnSec = 0;
        target.boosting = false;
        events.push({ type: 'collision', x: Math.round(target.x), y: Math.round(target.y), label: `FROZEN -${Math.round(dmg)}` });
      }
    }
    return { ok: true, events };
  }

  if (wSpec.type === 'scatter_flak') {
    [-20, -10, 0, 10, 20].forEach((spreadDeg) => {
      const bRad = ((actor.angle + spreadDeg) * Math.PI) / 180;
      room.projectiles.push({
        id: nextMpProjId++,
        ownerIndex,
        x: actor.x + cosRad * 28,
        y: actor.y + sinRad * 28,
        vx: Math.cos(bRad) * 690,
        vy: Math.sin(bRad) * 690,
        damage: wSpec.baseDamage,
        kind: 'flak',
        knockbackMult: wSpec.knockbackMult,
        label: 'FLAK',
        lifeSec: 0.5,
      });
    });
    events.push({ type: 'strike', x: Math.round(actor.x + cosRad * 32), y: Math.round(actor.y + sinRad * 32), color: 0xfdba74 });
    return { ok: true, events };
  }

  if (wSpec.type === 'grapple_harpoon') {
    room.projectiles.push({
      id: nextMpProjId++,
      ownerIndex,
      x: actor.x + cosRad * 30,
      y: actor.y + sinRad * 30,
      vx: cosRad * 760,
      vy: sinRad * 760,
      damage: wSpec.baseDamage,
      kind: 'harpoon',
      armorPiercePct: wSpec.armorPiercePct ?? 0.35,
      pullTarget: true,
      label: 'YANK',
      lifeSec: 0.72,
    });
    events.push({ type: 'laser', x: Math.round(actor.x + cosRad * 30), y: Math.round(actor.y + sinRad * 30), color: 0x34d399 });
    return { ok: true, events };
  }

  if (wSpec.type === 'cluster_mortar') {
    const dist = Math.min(wSpec.rangePx, Math.max(160, Math.hypot(target.x - actor.x, target.y - actor.y)));
    const flightSec = Math.max(0.45, Math.min(1.05, dist / 460));
    const sx = actor.x + cosRad * 26;
    const sy = actor.y + sinRad * 26;
    const vx = cosRad * (dist / flightSec);
    const vy = sinRad * (dist / flightSec);
    room.projectiles.push({
      id: nextMpProjId++,
      ownerIndex,
      x: sx,
      y: sy,
      vx,
      vy,
      damage: wSpec.baseDamage,
      kind: 'mortar',
      knockbackMult: wSpec.knockbackMult,
      ignoresPillars: true,
      arcHeight: 3.4,
      maxLifeSec: flightSec,
      landX: sx + vx * flightSec,
      landY: sy + vy * flightSec,
      splashRadius: 92,
      burnOnHitSec: 2.2,
      label: 'MORTAR',
      lifeSec: flightSec,
    });
    events.push({ type: 'hammer', x: Math.round(sx), y: Math.round(sy), label: 'MORTAR LAUNCH' });
    return { ok: true, events };
  }

  if (wSpec.type === 'vulcan_burst') {
    [
      { aDeg: actor.angle - 2.5, distAhead: 24 },
      { aDeg: actor.angle, distAhead: 46 },
      { aDeg: actor.angle + 2.5, distAhead: 68 },
    ].forEach((shot) => {
      const bRad = (shot.aDeg * Math.PI) / 180;
      room.projectiles.push({
        id: nextMpProjId++,
        ownerIndex,
        x: actor.x + Math.cos(bRad) * shot.distAhead,
        y: actor.y + Math.sin(bRad) * shot.distAhead,
        vx: Math.cos(bRad) * 860,
        vy: Math.sin(bRad) * 860,
        damage: wSpec.baseDamage,
        kind: 'vulcan',
        knockbackMult: wSpec.knockbackMult,
        label: 'VULCAN',
        lifeSec: 0.78,
      });
    });
    events.push({ type: 'strike', x: Math.round(actor.x + cosRad * 32), y: Math.round(actor.y + sinRad * 32), color: 0xfde047 });
    return { ok: true, events };
  }

  if (wSpec.type === 'sonic_repulsor') {
    let deflected = 0;
    for (let j = room.projectiles.length - 1; j >= 0; j--) {
      const pr = room.projectiles[j];
      if (pr.ownerIndex === ownerIndex) continue;
      const pDist = Math.hypot(pr.x - actor.x, pr.y - actor.y);
      const pBear = Math.abs(relativeBearingDeg(actor.x, actor.y, actor.angle, pr.x, pr.y));
      if (pDist <= wSpec.rangePx && pBear <= 62) {
        room.projectiles.splice(j, 1);
        deflected++;
      }
    }
    events.push({
      type: 'sonic',
      x: Math.round(actor.x + cosRad * 36),
      y: Math.round(actor.y + sinRad * 36),
      color: 0xa78bfa,
      label: deflected > 0 ? `DEFLECTED x${deflected}!` : undefined,
    });
    const dx = target.x - actor.x;
    const dy = target.y - actor.y;
    const dist = Math.hypot(dx, dy);
    const bearing = Math.abs(relativeBearingDeg(actor.x, actor.y, actor.angle, target.x, target.y));
    if (dist <= wSpec.rangePx && bearing <= 60) {
      const dmg = applyMpWeaponDamage(wSpec.baseDamage, target, actor, 0.1, 1.15, events, true);
      if (dmg > 0) {
        const nx = dx / Math.max(1, dist);
        const ny = dy / Math.max(1, dist);
        const massScale = Math.max(0.7, Math.min(1.5, actor.weightStat / Math.max(14, target.weightStat)));
        target.vx = nx * 365 * wSpec.knockbackMult * massScale * target.passives.knockbackResist;
        target.vy = ny * 365 * wSpec.knockbackMult * massScale * target.passives.knockbackResist;
        target.knockbackLockSec = 0.38;
        events.push({ type: 'collision', x: Math.round(target.x), y: Math.round(target.y), label: `BLAST -${Math.round(dmg)}` });
      }
    }
    return { ok: true, events };
  }

  const lungeSpd = wSpec.type === 'piston_ram' ? 420 : 335;
  actor.vx = cosRad * lungeSpd;
  actor.vy = sinRad * lungeSpd;
  actor.knockbackLockSec = 0.16;
  events.push({
    type: 'strike',
    x: Math.round(actor.x + cosRad * 32),
    y: Math.round(actor.y + sinRad * 32),
    color: wSpec.type === 'piston_ram' ? 0x94a3b8 : 0xfbbf24,
  });

  const dx = target.x - actor.x;
  const dy = target.y - actor.y;
  const dist = Math.hypot(dx, dy);
  const signedBearing = relativeBearingDeg(actor.x, actor.y, actor.angle, target.x, target.y);
  const bearing = Math.abs(signedBearing);
  if (dist <= wSpec.rangePx && bearing <= 72 && !segmentBlockedByPillar(actor.x, actor.y, target.x, target.y, blockers, 2).blocked) {
    const nx = dist > 0.01 ? dx / dist : 1;
    const ny = dist > 0.01 ? dy / dist : 0;
    // Compute closing speed from pre-lunge velocity (before overwriting actor.vx/vy)
    const closingSpeed = Math.max(0, (preLungeVx - target.vx) * nx + (preLungeVy - target.vy) * ny);
    const ramBonus = wSpec.type === 'piston_ram' ? closingSpeed * 0.032 : 0;
    const dmg = applyMpWeaponDamage(wSpec.baseDamage + actor.weightStat * 0.2 + ramBonus, target, actor, wSpec.armorPiercePct ?? 0, 1, events);
    if (dmg > 0) {
      const massScale = Math.max(0.6, Math.min(1.5, actor.weightStat / Math.max(14, target.weightStat)));
      target.vx = nx * 350 * wSpec.knockbackMult * massScale;
      target.vy = ny * 350 * wSpec.knockbackMult * massScale;
      target.knockbackLockSec = wSpec.type === 'piston_ram' ? 0.32 : 0.24;
      target.angularVel += (signedBearing === 0 ? 1 : Math.sign(signedBearing)) * Math.max(12, bearing) * 4.5;
      events.push({ type: 'collision', x: Math.round(target.x), y: Math.round(target.y), label: `${wSpec.label.toUpperCase()} -${Math.round(dmg)}` });
    }
  }
  return { ok: true, events };
}

export function triggerMpAbility(room: MpRoomState, userId: string): { ok: boolean; events: MpMatchEvent[] } {
  const events: MpMatchEvent[] = [];
  if (room.status !== 'running' || room.players.length < 2) return { ok: false, events };
  const idx = room.players.findIndex((pl) => pl.userId === userId);
  if (idx === -1) return { ok: false, events };
  const actor = room.players[idx];
  const target = room.players[1 - idx];
  if (actor.hp <= 0 || target.hp <= 0) return { ok: false, events };

  const effectiveAbilityCost = actor.ability.energyCost * actor.passives.abilityCostMult;
  if (actor.abilityCooldownSec > 0 || actor.energy < effectiveAbilityCost) return { ok: false, events };
  actor.energy = Math.max(0, actor.energy - effectiveAbilityCost);
  actor.energySpent = (actor.energySpent ?? 0) + effectiveAbilityCost;
  actor.abilityCooldownSec = actor.ability.cooldownSec * actor.passives.abilityCooldownMult;
  actor.abilityActiveSec = actor.ability.durationSec;
  actor.abilitiesUsed += 1;

  if (actor.ability.type === 'overdrive_dash') {
    const rad = (actor.angle * Math.PI) / 180;
    actor.vx = Math.cos(rad) * 440 * actor.passives.boostSpeedMult;
    actor.vy = Math.sin(rad) * 440 * actor.passives.boostSpeedMult;
    actor.knockbackLockSec = 0.22;
  } else if (actor.ability.type === 'emp_pulse') {
    const dist = Math.hypot(target.x - actor.x, target.y - actor.y);
    if (dist <= 175 * actor.passives.empRadiusMult) {
      target.empSlowSec = actor.ability.durationSec * actor.passives.empRadiusMult;
      target.energy = Math.max(0, target.energy - 18);
    }
  } else if (actor.ability.type === 'kinetic_brace') {
    actor.parryWindowSec = 0.28;
  } else if (actor.ability.type === 'hydraulic_flipper') {
    const dist = Math.hypot(target.x - actor.x, target.y - actor.y);
    if (dist <= 185) {
      const ang = Math.atan2(target.y - actor.y, target.x - actor.x);
      target.vx += Math.cos(ang) * 320;
      target.vy += Math.sin(ang) * 320;
      target.angularVel += 680;
      target.knockbackLockSec = 0.55;
      target.hp = Math.max(0, target.hp - 14);
    }
  } else if (actor.ability.type === 'napalm_surge') {
    const dist = Math.hypot(target.x - actor.x, target.y - actor.y);
    if (dist <= 290) {
      target.hp = Math.max(0, target.hp - (target.burnSec > 0 ? 22 : 12));
      target.burnSec = Math.max(target.burnSec, 4.0);
    }
  } else if (actor.ability.type === 'gravity_slam') {
    const rad = (actor.angle * Math.PI) / 180;
    actor.vx = Math.cos(rad) * 390;
    actor.vy = Math.sin(rad) * 390;
    const dist = Math.hypot(target.x - actor.x, target.y - actor.y);
    if (dist <= 240) {
      target.hp = Math.max(0, target.hp - 18);
      target.knockbackLockSec = 0.4;
    }
  } else if (actor.ability.type === 'vortex_pull') {
    const dist = Math.hypot(target.x - actor.x, target.y - actor.y);
    if (dist <= 320) {
      const ang = Math.atan2(actor.y - target.y, actor.x - target.x);
      target.vx += Math.cos(ang) * 280;
      target.vy += Math.sin(ang) * 280;
      target.energy = Math.max(0, target.energy - 16);
      target.hp = Math.max(0, target.hp - 8);
    }
  } else if (actor.ability.type === 'overload_burst') {
    const lowHpBonus = actor.hp < 35 ? 1.55 : 1.0;
    const dist = Math.hypot(target.x - actor.x, target.y - actor.y);
    if (dist <= 265) {
      const ang = Math.atan2(target.y - actor.y, target.x - actor.x);
      target.vx += Math.cos(ang) * 420;
      target.vy += Math.sin(ang) * 420;
      target.knockbackLockSec = 0.45;
      target.hp = Math.max(0, target.hp - Math.round(18 * lowHpBonus));
    }
  } else if (actor.ability.type === 'oil_slick') {
    const dist = Math.hypot(target.x - actor.x, target.y - actor.y);
    if (dist <= 260) {
      target.angularVel += 420;
      target.hp = Math.max(0, target.hp - (target.burnSec > 0 ? 18 : 6));
      if (target.burnSec > 0) target.burnSec = 4.5;
    }
  } else if (actor.ability.type === 'frost_nova') {
    const dist = Math.hypot(target.x - actor.x, target.y - actor.y);
    if (dist <= 250) {
      target.frostSlowSec = 3.2;
      target.hp = Math.max(0, target.hp - 15);
    }
  } else if (actor.ability.type === 'chain_lightning') {
    target.energy = Math.max(0, target.energy - 30);
    target.empSlowSec = Math.max(target.empSlowSec, 1.4);
    target.hp = Math.max(0, target.hp - 16);
  } else if (actor.ability.type === 'grapple_suplex') {
    const dist = Math.hypot(target.x - actor.x, target.y - actor.y);
    if (dist <= 360) {
      const rad = (actor.angle * Math.PI) / 180;
      target.x = actor.x - Math.cos(rad) * 110;
      target.y = actor.y - Math.sin(rad) * 110;
      target.angularVel += 720;
      target.knockbackLockSec = 0.65;
      target.hp = Math.max(0, target.hp - 19);
    }
  } else if (actor.ability.type === 'saw_cyclone') {
    const dist = Math.hypot(target.x - actor.x, target.y - actor.y);
    if (dist <= 190) {
      target.hp = Math.max(0, target.hp - 16);
      target.knockbackLockSec = 0.35;
    }
  } else if (actor.ability.type === 'plasma_barrage') {
    target.hp = Math.max(0, target.hp - 18);
    target.knockbackLockSec = 0.25;
  } else if (actor.ability.type === 'orbital_beam') {
    target.hp = Math.max(0, target.hp - 22);
    target.knockbackLockSec = 0.45;
  } else if (actor.ability.type === 'solar_flare') {
    actor.energy = Math.min(100, actor.energy + 35);
    actor.hp = Math.min(100, actor.hp + 12);
    const dist = Math.hypot(target.x - actor.x, target.y - actor.y);
    if (dist <= 240) {
      target.burnSec = Math.max(target.burnSec, 2.5);
      target.hp = Math.max(0, target.hp - 10);
    }
  } else if (actor.ability.type === 'aegis_fortress') {
    actor.parryWindowSec = 1.6;
    actor.hp = Math.min(100, actor.hp + 10);
    const dist = Math.hypot(target.x - actor.x, target.y - actor.y);
    if (dist <= 210) {
      const ang = Math.atan2(target.y - actor.y, target.x - actor.x);
      target.vx += Math.cos(ang) * 360;
      target.vy += Math.sin(ang) * 360;
      target.knockbackLockSec = 0.4;
    }
  }

  appendRoomLog(room, `${actor.username} activated ${actor.ability.label}!`);
  events.push({
    type: 'ability',
    abilityType: actor.ability.type,
    x: Math.round(actor.x),
    y: Math.round(actor.y),
    label: actor.ability.label,
  });
  return { ok: true, events };
}

export function stepMpSimulation(
  room: MpRoomState,
  dt = 0.05,
  rng: () => number = Math.random
): { events: MpMatchEvent[]; finished: boolean; winnerIndex: number; winnerName: string } {
  const events: MpMatchEvent[] = [];
  if (room.status !== 'running') {
    return { events, finished: false, winnerIndex: -1, winnerName: 'Draw' };
  }
  const [p1, p2] = room.players;
  if (!p1 || !p2) {
    return { events, finished: false, winnerIndex: -1, winnerName: 'Draw' };
  }

  room.elapsedSec += dt;
  if (room.collisionCooldown > 0) room.collisionCooldown = Math.max(0, room.collisionCooldown - dt);

  const envId = normalizeArenaEnvironment(room.environment);
  const { pillars, pads, saws, flippers, pulverizers } = getArenaLayoutGeometry(room.mode, room.layout || 'standard');
  const cargoPods = getEnvCargoPods(envId, room.mode, room.elapsedSec);
  const magPylons = getEnvMagnetPylons(envId, room.mode, room.layout || 'standard');
  const blockers = buildBlockingObstacles(room, pillars, cargoPods, magPylons);

  for (let i = 0; i < 2; i++) {
    const p = room.players[i];
    const opp = room.players[1 - i];
    p.turnBudgetRemaining = MAX_MANUAL_TURN_BUDGET_DEG;
    if (p.abilityCooldownSec > 0) p.abilityCooldownSec = Math.max(0, p.abilityCooldownSec - dt);
    if (p.abilityActiveSec > 0) p.abilityActiveSec = Math.max(0, p.abilityActiveSec - dt);
    if (p.strikeCooldownSec > 0) p.strikeCooldownSec = Math.max(0, p.strikeCooldownSec - dt);
    if (p.secondaryStrikeCooldownSec > 0) p.secondaryStrikeCooldownSec = Math.max(0, p.secondaryStrikeCooldownSec - dt);
    if (p.contactSawCooldownSec > 0) p.contactSawCooldownSec = Math.max(0, p.contactSawCooldownSec - dt);
    if (p.sawCooldownSec > 0) p.sawCooldownSec = Math.max(0, p.sawCooldownSec - dt);
    if (p.flipperCooldownSec > 0) p.flipperCooldownSec = Math.max(0, p.flipperCooldownSec - dt);
    if (p.wallSlamCooldownSec > 0) p.wallSlamCooldownSec = Math.max(0, p.wallSlamCooldownSec - dt);
    if (p.empSlowSec > 0) p.empSlowSec = Math.max(0, p.empSlowSec - dt);
    if (p.frostSlowSec > 0) p.frostSlowSec = Math.max(0, p.frostSlowSec - dt);
    p.lastDamagedSec += dt;
    if (p.passives.hpRegenPerSec > 0 && p.hp > 0 && p.hp < 100 && p.lastDamagedSec >= 2.0) {
      p.hp = Math.min(100, p.hp + p.passives.hpRegenPerSec * dt);
    }
    if (p.knockbackLockSec > 0) p.knockbackLockSec = Math.max(0, p.knockbackLockSec - dt);
    if (p.parryWindowSec > 0) p.parryWindowSec = Math.max(0, p.parryWindowSec - dt);
    if (p.overchargeSec > 0) p.overchargeSec = Math.max(0, p.overchargeSec - dt);
    if (p.pulverizerCooldownSec > 0) p.pulverizerCooldownSec = Math.max(0, p.pulverizerCooldownSec - dt);

    // Dead bots cannot act on the tick they died
    if (p.hp <= 0) {
      p.boosting = false;
      continue;
    }

    if (p.burnSec > 0) {
      p.burnSec = Math.max(0, p.burnSec - dt * p.passives.burnDecayMult);
      const burnDmg = 3.2 * dt;
      p.hp = Math.max(0, p.hp - burnDmg);
      p.damageTaken += burnDmg;
      opp.damageDealt += burnDmg;
      if (p.hp <= 0) {
        p.boosting = false;
        continue;
      }
    }

    let throttle = p.inputThrottle;
    let strafe = p.inputStrafe;
    let speedCap = 100;
    p.boosting = false;

    if (p.controlMode === 'autonomous' && p.interpreter) {
      const sensors = computeMpSensorSnapshot(room, p, opp, blockers);
      const out = p.interpreter.step(dt, sensors);
      throttle = out.throttle;
      strafe = out.strafe || 0;
      speedCap = out.speedCapPct;
      if (out.turnDeltaDeg !== 0) p.angle += out.turnDeltaDeg;
      if (out.activateAbility) events.push(...triggerMpAbility(room, p.userId).events);
      if (out.performStrike) events.push(...performMpAttack(room, p.userId).events);
    } else {
      const turnRate = (p.inputBoost || p.overchargeSec > 0 ? 240 : 200) * p.passives.turnRateMult;
      p.angle += p.inputTurn * turnRate * dt;
      if (
        (p.overchargeSec > 0 || (p.inputBoost && !p.brownout && p.energy > 4)) &&
        (Math.abs(throttle) > 0 || Math.abs(strafe) > 0)
      ) {
        p.boosting = true;
        if (p.overchargeSec <= 0) {
          const boostCost = 8 * p.passives.boostDrainMult * dt;
          p.energy = Math.max(0, p.energy - boostCost);
          p.energySpent = (p.energySpent ?? 0) + boostCost;
        }
      }
    }

    const kinOut = integrateBotKinematics(p, { throttle, strafe, speedCapPct: speedCap }, dt, pillars, pads, {
      environment: envId,
      mode: room.mode,
      layout: room.layout || 'standard',
      elapsedSec: room.elapsedSec,
      barriers: room.envBarriers,
    });
    const { wallSlamDmg, inCryoPool, brokenBarriers } = kinOut;
    if (inCryoPool && p.burnSec > 0) {
      p.burnSec = Math.max(0, p.burnSec - dt * 2.5);
    }
    for (const br of brokenBarriers) {
      events.push({ type: 'barrier_break', x: br.x, y: br.y, label: br.kind === 'cryo_crystal' ? 'ICE SHATTERED!' : 'RUIN COLLAPSED!' });
    }
    const curSpd = Math.hypot(p.vx, p.vy);
    if (curSpd > (p.peakSpeed || 0)) p.peakSpeed = Math.round(curSpd);
    if (wallSlamDmg > 0) {
      // Track self-inflicted/environmental wall slam only on the damaged bot
      p.damageTaken += wallSlamDmg;
      events.push({ type: 'collision', x: Math.round(p.x), y: Math.round(p.y), label: `WALL SLAM -${wallSlamDmg}` });
    }

    if (p.hp <= 0) continue;

    if (p.sawCooldownSec <= 0) {
      for (const s of saws) {
        const sdx = p.x - s.x;
        const sdy = p.y - s.y;
        const sdist = Math.hypot(sdx, sdy);
        if (sdist <= s.r + 18) {
          p.sawCooldownSec = 0.6;
          p.hp = Math.max(0, p.hp - 9);
          p.damageTaken += 9;
          const nx = sdist > 0.01 ? sdx / sdist : 1;
          const ny = sdist > 0.01 ? sdy / sdist : 0;
          p.vx = nx * 240;
          p.vy = ny * 240;
          p.knockbackLockSec = 0.16;
          events.push({ type: 'collision', x: s.x, y: s.y, label: 'KILLSAW -9' });
          break;
        }
      }
    }

    if (p.hp <= 0) continue;

    if (p.flipperCooldownSec <= 0) {
      for (const fl of flippers) {
        if (Math.hypot(p.x - fl.x, p.y - fl.y) <= fl.r + 16) {
          p.flipperCooldownSec = 1.6;
          const ang = Math.atan2(ARENA_CENTER_Y - fl.y, ARENA_CENTER_X - fl.x);
          p.vx = Math.cos(ang) * 400;
          p.vy = Math.sin(ang) * 400;
          p.knockbackLockSec = 0.25;
          events.push({ type: 'flipper', x: fl.x, y: fl.y, label: 'FLIPPER!' });
          break;
        }
      }
    }
  }

  // Telegraphed Corner Hydraulic Pulverizers (0.45s arming wind-up matching local mode)
  if (!room.pulverizersState) room.pulverizersState = {};
  for (const pv of pulverizers) {
    const key = `${pv.x}_${pv.y}`;
    const st = (room.pulverizersState[key] ??= { armingSec: 0, cooldownSec: 0 });
    if (st.cooldownSec > 0) st.cooldownSec = Math.max(0, st.cooldownSec - dt);
    if (st.armingSec > 0) {
      st.armingSec = Math.max(0, st.armingSec - dt);
      if (st.armingSec <= 0) {
        st.cooldownSec = 2.6;
        events.push({ type: 'pulverizer_slam', x: pv.x, y: pv.y });
        for (let bi = 0; bi < 2; bi++) {
          const tgt = room.players[bi];
          if (tgt.hp <= 0) continue;
          if (Math.hypot(tgt.x - pv.x, tgt.y - pv.y) <= pv.r + 18) {
            const armorFactor = Math.max(0.45, 1 - clampStat(tgt.durabilityStat, 50, 0, 100) * 0.003);
            const pDmg = 16 * armorFactor;
            tgt.hp = Math.max(0, tgt.hp - pDmg);
            tgt.damageTaken += pDmg;
            const kAng = Math.atan2(ARENA_CENTER_Y - pv.y, ARENA_CENTER_X - pv.x);
            tgt.vx = Math.cos(kAng) * 260;
            tgt.vy = Math.sin(kAng) * 260;
            tgt.knockbackLockSec = 0.28;
            events.push({ type: 'collision', x: Math.round(tgt.x), y: Math.round(tgt.y), label: `PULVERIZED -${Math.round(pDmg)}` });
          }
        }
      }
    } else if (st.cooldownSec <= 0) {
      const triggered = room.players.some((tgt) => tgt.hp > 0 && Math.hypot(tgt.x - pv.x, tgt.y - pv.y) <= pv.r + 16);
      if (triggered) {
        st.armingSec = 0.45;
        events.push({ type: 'pulverizer_arm', x: pv.x, y: pv.y, label: 'CRUSHER!' });
      }
    }
  }

  // Overgrown Ruin Pressure-Plate Kinetic Shock Traps
  if (envId === 'overgrown_ruin' && room.envPlates?.length) {
    const plateOutcome = stepPressurePlates(room.envPlates, [p1, p2], dt);
    for (const ap of plateOutcome.armedPlates) {
      events.push({ type: 'plate_arm', x: ap.x, y: ap.y, label: 'TRAP ARMED!' });
    }
    for (const tp of plateOutcome.triggeredPlates) {
      events.push({ type: 'plate_trigger', x: tp.plate.x, y: tp.plate.y });
      for (const h of tp.hits) {
        const tgt = room.players[h.botIndex];
        tgt.damageTaken += h.dmg;
        events.push({ type: 'collision', x: Math.round(tgt.x), y: Math.round(tgt.y), label: `SHOCK TRAP -${h.dmg}` });
      }
    }
  }

  for (let i = room.projectiles.length - 1; i >= 0; i--) {
    const pr = room.projectiles[i];
    const target = room.players[1 - pr.ownerIndex];
    const attacker = room.players[pr.ownerIndex];

    if (pr.isHoming && target.hp > 0) {
      const spd = Math.hypot(pr.vx, pr.vy) || 440;
      const desiredAng = Math.atan2(target.y - pr.y, target.x - pr.x);
      const curAng = Math.atan2(pr.vy, pr.vx);
      let dAng = desiredAng - curAng;
      while (dAng > Math.PI) dAng -= Math.PI * 2;
      while (dAng < -Math.PI) dAng += Math.PI * 2;
      const nextAng = curAng + Math.sign(dAng) * Math.min(Math.abs(dAng), 2.8 * dt);
      pr.vx = Math.cos(nextAng) * spd;
      pr.vy = Math.sin(nextAng) * spd;
    }

    const prevX = pr.x;
    const prevY = pr.y;
    pr.lifeSec -= dt;
    pr.x += pr.vx * dt;
    pr.y += pr.vy * dt;
    let rm = pr.lifeSec <= 0 || pr.x < 18 || pr.x > ARENA_WIDTH - 18 || pr.y < 18 || pr.y > ARENA_HEIGHT - 18;
    let hitPillar = false;
    if (!rm && !pr.ignoresPillars) {
      for (const pil of pillars) {
        if (Math.hypot(pr.x - pil.x, pr.y - pil.y) <= pil.r + 4) {
          hitPillar = true;
          rm = true;
          break;
        }
      }
    }
    if (!rm && room.envBarriers) {
      for (const bar of room.envBarriers) {
        if (bar.hp <= 0) continue;
        if (Math.hypot(pr.x - bar.x, pr.y - bar.y) <= bar.r + 4) {
          bar.hp = Math.max(0, bar.hp - Math.round(pr.damage * 1.1));
          if (bar.hp <= 0) {
            events.push({ type: 'barrier_break', x: bar.x, y: bar.y, label: bar.kind === 'cryo_crystal' ? 'ICE SHATTERED!' : 'RUIN COLLAPSED!' });
          }
          hitPillar = true;
          rm = true;
          break;
        }
      }
    }
    if (!rm && (cargoPods.length > 0 || magPylons.length > 0)) {
      for (const pod of cargoPods) {
        if (Math.hypot(pr.x - pod.x, pr.y - pod.y) <= pod.r + 4) {
          hitPillar = true;
          rm = true;
          break;
        }
      }
      if (!rm) {
        for (const mag of magPylons) {
          if (Math.hypot(pr.x - mag.x, pr.y - mag.y) <= mag.coreRadius + 4) {
            hitPillar = true;
            rm = true;
            break;
          }
        }
      }
    }
    const directHit = !rm && target.hp > 0 && distPointToSegment(target.x, target.y, prevX, prevY, pr.x, pr.y) <= 28;
    if (directHit || (pr.splashRadius && (rm || hitPillar) && target.hp > 0)) {
      const distToTarget = Math.hypot(pr.x - target.x, pr.y - target.y);
      if (directHit) {
        const isEnergyProj = pr.kind === 'plasma';
        const dmg = applyMpWeaponDamage(pr.damage, target, attacker, pr.armorPiercePct ?? 0, pr.shieldBreakMult ?? 1, events, isEnergyProj);
        if (dmg > 0) {
          if (pr.pullTarget) {
            const pdx = attacker.x - target.x;
            const pdy = attacker.y - target.y;
            const pdist = Math.max(1, Math.hypot(pdx, pdy));
            target.vx = (pdx / pdist) * 440;
            target.vy = (pdy / pdist) * 440;
            target.knockbackLockSec = Math.max(target.knockbackLockSec, 0.36);
            events.push({ type: 'harpoon', x: Math.round(attacker.x), y: Math.round(attacker.y), x2: Math.round(target.x), y2: Math.round(target.y), color: 0x34d399 });
          } else if (pr.knockbackMult && pr.knockbackMult >= 0.5) {
            const spdMag = Math.max(1, Math.hypot(pr.vx, pr.vy));
            target.vx += (pr.vx / spdMag) * 230 * pr.knockbackMult * target.passives.knockbackResist;
            target.vy += (pr.vy / spdMag) * 230 * pr.knockbackMult * target.passives.knockbackResist;
          }
          if (pr.burnOnHitSec) target.burnSec = Math.max(target.burnSec, pr.burnOnHitSec);
          if (pr.frostOnHitSec) target.frostSlowSec = Math.max(target.frostSlowSec, pr.frostOnHitSec);
          events.push({ type: 'collision', x: Math.round(target.x), y: Math.round(target.y), label: `${pr.label || 'LASER'} -${Math.round(dmg)}` });
        }
        rm = true;
      } else if (pr.splashRadius && distToTarget <= pr.splashRadius) {
        const falloff = Math.max(0.35, 1 - (distToTarget / pr.splashRadius) * 0.55);
        const dmg = applyMpWeaponDamage(pr.damage * falloff, target, attacker, 0, 1, events);
        if (dmg > 0) {
          if (pr.burnOnHitSec) target.burnSec = Math.max(target.burnSec, pr.burnOnHitSec);
          events.push({ type: 'collision', x: Math.round(target.x), y: Math.round(target.y), label: `SPLASH -${Math.round(dmg)}` });
        }
      }
    }
    if (rm) room.projectiles.splice(i, 1);
  }

  if (!room.repairCrate) {
    room.nextCrateTimer -= dt;
    if (room.nextCrateTimer <= 0) {
      room.nextCrateTimer = 11.5;
      const kind = room.nextCrateKind === 'overcharge' ? 'overcharge' : 'repair';
      room.nextCrateKind = kind === 'repair' ? 'overcharge' : 'repair';
      const crateBlockers = buildBlockingObstacles(room, pillars, [], magPylons);
      const pos = findSafeCratePosition(crateBlockers, rng);
      room.repairCrate = { x: pos.x, y: pos.y, kind };
      appendRoomLog(room, kind === 'overcharge' ? 'Overcharge Core dropped in the pit!' : 'Nano-Repair Crate dropped in the pit!');
    }
  } else {
    const d1Crate = p1.hp > 0 ? Math.hypot(p1.x - room.repairCrate.x, p1.y - room.repairCrate.y) : Infinity;
    const d2Crate = p2.hp > 0 ? Math.hypot(p2.x - room.repairCrate.x, p2.y - room.repairCrate.y) : Infinity;
    const p1In = d1Crate < 32;
    const p2In = d2Crate < 32;
    let picker: MpPlayerState | null = null;
    if (p1In && p2In) {
      picker = d1Crate < d2Crate ? p1 : d2Crate < d1Crate ? p2 : null;
    } else if (p1In) {
      picker = p1;
    } else if (p2In) {
      picker = p2;
    }
    if (picker) {
      if (room.repairCrate.kind === 'overcharge') {
        picker.overchargeSec = 4.5;
        picker.strikeCooldownSec = 0;
        picker.secondaryStrikeCooldownSec = 0;
        picker.energy = Math.min(100, picker.energy + 35);
        events.push({
          type: 'overcharge',
          x: Math.round(room.repairCrate.x),
          y: Math.round(room.repairCrate.y),
          label: 'OVERCHARGE 4.5s!',
        });
      } else {
        picker.hp = Math.min(100, picker.hp + 18);
        picker.energy = Math.min(100, picker.energy + 30);
        events.push({
          type: 'capture',
          x: Math.round(room.repairCrate.x),
          y: Math.round(room.repairCrate.y),
          label: '+18 HP / +30 ENR',
        });
      }
      room.repairCrate = null;
    }
  }

  for (let i = 0; i < 2; i++) {
    const sawBot = room.players[i];
    const prey = room.players[1 - i];
    if (sawBot.hp <= 0 || prey.hp <= 0) continue;
    const hasSpinner = sawBot.weapon.type === 'kinetic_spinner' || sawBot.secondaryWeapon?.type === 'kinetic_spinner';
    if (!hasSpinner || sawBot.contactSawCooldownSec > 0) continue;
    const sDist = Math.hypot(prey.x - sawBot.x, prey.y - sawBot.y);
    const sBear = Math.abs(relativeBearingDeg(sawBot.x, sawBot.y, sawBot.angle, prey.x, prey.y));
    if (sDist <= 62 && sBear <= 58) {
      sawBot.contactSawCooldownSec = KINETIC_SHRED_COOLDOWN_SEC;
      const sawDmg = applyMpWeaponDamage(KINETIC_SHRED_DAMAGE, prey, sawBot, 0.1, 1, events);
      if (sawDmg > 0) {
        events.push({ type: 'collision', x: Math.round(prey.x), y: Math.round(prey.y), label: `SHRED -${Math.round(sawDmg)}` });
      }
    }
  }

  const col = resolveBotToBotCollision(p1, p2, room.collisionCooldown <= 0 && p1.hp > 0 && p2.hp > 0);
  if (col.damaged) {
    room.collisionCooldown = 0.35;
    p1.damageTaken += col.dmgToP1;
    p1.damageDealt += col.dmgToP2;
    p2.damageTaken += col.dmgToP2;
    p2.damageDealt += col.dmgToP1;
    p1.collisions += 1;
    p2.collisions += 1;
    p1.score += Math.round(col.dmgToP2 * 2.5);
    p2.score += Math.round(col.dmgToP1 * 2.5);

    if (col.p1Parried) events.push({ type: 'collision', x: Math.round(p1.x), y: Math.round(p1.y), label: 'PARRY SLAM!' });
    if (col.p2Parried) events.push({ type: 'collision', x: Math.round(p2.x), y: Math.round(p2.y), label: 'PARRY SLAM!' });
    if (col.relSpd > 240 && !col.p1Parried && !col.p2Parried) {
      events.push({ type: 'sonic', x: Math.round((p1.x + p2.x) * 0.5), y: Math.round((p1.y + p2.y) * 0.5), color: 0xfde047, label: 'HEAVY CLASH!' });
    }
    if (p1.passives.thornsDamage > 0 && p2.hp > 0) {
      p2.hp = Math.max(0, p2.hp - p1.passives.thornsDamage);
      p2.lastDamagedSec = 0;
      p2.damageTaken += p1.passives.thornsDamage;
      p1.damageDealt += p1.passives.thornsDamage;
      events.push({ type: 'collision', x: Math.round(p2.x), y: Math.round(p2.y), label: `THORNS -${p1.passives.thornsDamage}` });
    }
    if (p2.passives.thornsDamage > 0 && p1.hp > 0) {
      p1.hp = Math.max(0, p1.hp - p2.passives.thornsDamage);
      p1.lastDamagedSec = 0;
      p1.damageTaken += p2.passives.thornsDamage;
      p2.damageDealt += p2.passives.thornsDamage;
      events.push({ type: 'collision', x: Math.round(p1.x), y: Math.round(p1.y), label: `THORNS -${p2.passives.thornsDamage}` });
    }
    if (p1.passives.ramDamageMult > 1.0 && col.dmgToP2 > 0 && p2.hp > 0) {
      const extra = col.dmgToP2 * (p1.passives.ramDamageMult - 1.0);
      p2.hp = Math.max(0, p2.hp - extra);
      p2.damageTaken += extra;
      p1.damageDealt += extra;
    }
    if (p2.passives.ramDamageMult > 1.0 && col.dmgToP1 > 0 && p1.hp > 0) {
      const extra = col.dmgToP1 * (p2.passives.ramDamageMult - 1.0);
      p1.hp = Math.max(0, p1.hp - extra);
      p1.damageTaken += extra;
      p2.damageDealt += extra;
    }

    if (room.mode === 'capture_flag' && col.relSpd > 150) {
      if (p1.hasFlag && col.dmgToP1 > 9) {
        p1.hasFlag = false;
        room.flagPos = { x: p1.x, y: p1.y };
        events.push({ type: 'drop', x: Math.round(p1.x), y: Math.round(p1.y), label: 'FLAG DROPPED!' });
      } else if (p2.hasFlag && col.dmgToP2 > 9) {
        p2.hasFlag = false;
        room.flagPos = { x: p2.x, y: p2.y };
        events.push({ type: 'drop', x: Math.round(p2.x), y: Math.round(p2.y), label: 'FLAG DROPPED!' });
      }
    }

    events.push({
      type: 'collision',
      x: Math.round((p1.x + p2.x) / 2),
      y: Math.round((p1.y + p2.y) / 2),
      p1Dmg: Math.round(col.dmgToP1),
      p2Dmg: Math.round(col.dmgToP2),
    });
  }

  const remaining = ARENA_TIME_LIMIT_SEC - room.elapsedSec;
  if (remaining <= ARENA_SUDDEN_DEATH_SEC && !room.suddenDeath) {
    room.suddenDeath = true;
    appendRoomLog(room, 'SUDDEN DEATH ACTIVE!');
  }

  if (room.mode === 'king_of_arena') {
    for (const p of room.players) {
      if (p.hp > 0 && Math.hypot(p.x - ARENA_CENTER_X, p.y - ARENA_CENTER_Y) < KING_ZONE_RADIUS) p.score += 26 * dt;
    }
  } else if (room.mode === 'capture_flag') {
    if (!p1.hasFlag && !p2.hasFlag) {
      const d1Flag = p1.hp > 0 ? Math.hypot(p1.x - room.flagPos.x, p1.y - room.flagPos.y) : Infinity;
      const d2Flag = p2.hp > 0 ? Math.hypot(p2.x - room.flagPos.x, p2.y - room.flagPos.y) : Infinity;
      const p1In = d1Flag < 36;
      const p2In = d2Flag < 36;
      if (p1In && (!p2In || d1Flag < d2Flag)) {
        p1.hasFlag = true;
        appendRoomLog(room, `${p1.username} grabbed the energy flag!`);
        events.push({ type: 'capture', x: Math.round(p1.x), y: Math.round(p1.y), label: 'FLAG TAKEN' });
      } else if (p2In && (!p1In || d2Flag < d1Flag)) {
        p2.hasFlag = true;
        appendRoomLog(room, `${p2.username} grabbed the energy flag!`);
        events.push({ type: 'capture', x: Math.round(p2.x), y: Math.round(p2.y), label: 'FLAG TAKEN' });
      }
    }
    if (p1.hasFlag) {
      if (p1.hp <= 0) {
        p1.hasFlag = false;
        room.flagPos = { x: p1.x, y: p1.y };
        events.push({ type: 'drop', x: Math.round(p1.x), y: Math.round(p1.y), label: 'FLAG DROPPED!' });
      } else {
        room.flagPos = { x: p1.x, y: p1.y };
        if (p1.x < CTF_CAPTURE_X_MIN) {
          p1.score += 250;
          p1.hasFlag = false;
          room.flagPos = { x: ARENA_CENTER_X, y: ARENA_CENTER_Y };
          appendRoomLog(room, `${p1.username} scored a Flag Capture!`);
          events.push({ type: 'capture', x: CTF_CAPTURE_X_MIN, y: ARENA_CENTER_Y, label: '+250 CAPTURE!' });
        }
      }
    } else if (p2.hasFlag) {
      if (p2.hp <= 0) {
        p2.hasFlag = false;
        room.flagPos = { x: p2.x, y: p2.y };
        events.push({ type: 'drop', x: Math.round(p2.x), y: Math.round(p2.y), label: 'FLAG DROPPED!' });
      } else {
        room.flagPos = { x: p2.x, y: p2.y };
        if (p2.x > CTF_CAPTURE_X_MAX) {
          p2.score += 250;
          p2.hasFlag = false;
          room.flagPos = { x: ARENA_CENTER_X, y: ARENA_CENTER_Y };
          appendRoomLog(room, `${p2.username} scored a Flag Capture!`);
          events.push({ type: 'capture', x: CTF_CAPTURE_X_MAX, y: ARENA_CENTER_Y, label: '+250 CAPTURE!' });
        }
      }
    }
  } else if (room.mode === 'last_standing' && room.suddenDeath) {
    const shrink = (ARENA_SUDDEN_DEATH_SEC - remaining) * LAST_STANDING_SD_SHRINK_PER_SEC;
    const minX = 16 + shrink;
    const maxX = ARENA_WIDTH - 16 - shrink;
    const minY = 16 + shrink * 0.55;
    const maxY = ARENA_HEIGHT - 16 - shrink * 0.55;
    for (const p of room.players) {
      if (p.hp > 0 && (p.x < minX || p.x > maxX || p.y < minY || p.y > maxY)) {
        const sdDmg = 16 * dt;
        p.hp = Math.max(0, p.hp - sdDmg);
        p.damageTaken += sdDmg;
      }
    }
  }

  let finished = false;
  let winnerIndex = -1;
  if (room.mode === 'sumo') {
    if (room.suddenDeath) {
      room.sumoRadius = Math.max(SUMO_MIN_RADIUS, SUMO_INITIAL_RADIUS - (ARENA_SUDDEN_DEATH_SEC - remaining) * SUMO_SHRINK_PER_SEC);
    }
    const d1 = Math.hypot(p1.x - ARENA_CENTER_X, p1.y - ARENA_CENTER_Y);
    const d2 = Math.hypot(p2.x - ARENA_CENTER_X, p2.y - ARENA_CENTER_Y);
    const p1Out = d1 > room.sumoRadius + 4;
    const p2Out = d2 > room.sumoRadius + 4;
    if (p1Out && p2Out) {
      p1.hp = 0;
      p2.hp = 0;
      winnerIndex = -1;
      finished = true;
    } else if (p1Out) {
      p1.hp = 0;
      p2.score += 300;
      winnerIndex = 1;
      finished = true;
    } else if (p2Out) {
      p2.hp = 0;
      p1.score += 300;
      winnerIndex = 0;
      finished = true;
    }
  }

  if (p1.hp <= 0 || p2.hp <= 0 || room.elapsedSec >= ARENA_TIME_LIMIT_SEC) {
    finished = true;
    if (winnerIndex === -1 && !(room.mode === 'sumo' && p1.hp <= 0 && p2.hp <= 0)) {
      if (p1.hp <= 0 && p2.hp > 0) winnerIndex = 1;
      else if (p2.hp <= 0 && p1.hp > 0) winnerIndex = 0;
      else if (p1.score + p1.hp * 2 > p2.score + p2.hp * 2) winnerIndex = 0;
      else if (p2.score + p2.hp * 2 > p1.score + p1.hp * 2) winnerIndex = 1;
    }
  }

  const winnerName = winnerIndex === 0 ? p1.username : winnerIndex === 1 ? p2.username : 'Draw';
  if (finished) {
    room.status = 'finished';
    room.winnerIndex = winnerIndex;
    appendRoomLog(room, `Match Complete! Winner: ${winnerName}`);
  }

  return { events, finished, winnerIndex, winnerName };
}

export function computeEloDeltas(elo0: number, elo1: number, winnerIndex: number): [number, number] {
  const exp0 = 1 / (1 + Math.pow(10, (elo1 - elo0) / 400));
  const score0 = winnerIndex === 0 ? 1 : winnerIndex === 1 ? 0 : 0.5;
  const delta0 = Math.round(32 * (score0 - exp0));
  return [delta0, -delta0];
}
