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
  ARENA_WIDTH,
  CRATE_SPAWN_BOUNDS,
  CTF_CAPTURE_X_MAX,
  CTF_CAPTURE_X_MIN,
  getArenaLayoutGeometry,
  getEnvBreakableBarriers,
  getEnvCargoPods,
  getEnvMagnetPylons,
  getEnvPressurePlates,
  KING_ZONE_RADIUS,
  LAST_STANDING_SD_SHRINK_PER_SEC,
  normalizeArenaEnvironment,
  SPAWN_P1,
  SPAWN_P2,
  SUMO_INITIAL_RADIUS,
  SUMO_MIN_RADIUS,
  SUMO_SHRINK_PER_SEC,
} from '../constants/arena';
import { AbilitySpec, resolveRobotAbility, resolveRobotLoadout, WeaponSpec } from './battleHelpers';
import {
  clampAngleDelta,
  integrateBotKinematics,
  relativeBearingDeg,
  resolveBotToBotCollision,
  segmentBlockedByPillar,
  stepPressurePlates,
} from './battlePhysics';
import { SafeRobotInterpreter } from './robotInterpreter';

export interface MpProjectileState {
  ownerIndex: 0 | 1;
  x: number;
  y: number;
  vx: number;
  vy: number;
  damage: number;
  kind?: 'plasma' | 'missile';
  knockbackMult?: number;
  armorPiercePct?: number;
  shieldBreakMult?: number;
  isHoming?: boolean;
  splashRadius?: number;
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
  collisions: number;
  abilitiesUsed: number;
  peakSpeed: number;
  lastInputSeq: number;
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

export function createMpPlayerState(
  input: MpPlayerBuildInput,
  dbRobot: RobotDesign | null,
  slotIndex: 0 | 1
): MpPlayerState {
  const chassisType = dbRobot?.chassisType || 'body_basic';
  const components = dbRobot?.components || [];
  const ability = resolveRobotAbility(chassisType, components);
  const loadout = resolveRobotLoadout(chassisType, components);
  const weapon = loadout.primary;

  return {
    connectionId: input.connectionId,
    userId: input.userId,
    username: input.username,
    robotId: input.robotId,
    robotName: dbRobot?.name || input.robotName,
    chassisType,
    components,
    appearance: dbRobot?.appearance,
    controlMode: input.controlMode === 'autonomous' ? 'autonomous' : 'manual',
    speedStat: dbRobot?.stats.speed ?? 50,
    accelStat: dbRobot?.stats.acceleration ?? dbRobot?.stats.speed ?? 50,
    durabilityStat: dbRobot?.stats.durability ?? 50,
    stabilityStat: dbRobot?.stats.stability ?? 50,
    weightStat: dbRobot?.stats.weight ?? 15,
    maxEnergy: Math.max(100, dbRobot?.stats.batteryCapacity ?? 180),
    sensorRange: dbRobot?.stats.sensorRange ?? 140,
    hasFrontArmor: components.some(
      (c) =>
        c.componentId === 'add_armor_plate' ||
        c.componentId === 'sensor_touch' ||
        c.componentId === 'add_plasma_shield' ||
        c.componentId === 'add_hydraulic_ram'
    ),
    ability,
    weapon,
    secondaryWeapon: loadout.secondary,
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
    knockbackLockSec: 0,
    parryWindowSec: 0,
    overchargeSec: 0,
    pulverizerCooldownSec: 0,
    angularVel: 0,
    brownout: false,
    boosting: false,
    hasFlag: false,
    compiledProgram: dbRobot?.program?.compiled || FALLBACK_PROGRAM,
    ready: false,
    rematchRequested: false,
    disconnected: false,
    x: slotIndex === 0 ? SPAWN_P1.x : SPAWN_P2.x,
    y: slotIndex === 0 ? SPAWN_P1.y : SPAWN_P2.y,
    angle: slotIndex === 0 ? SPAWN_P1.angle : SPAWN_P2.angle,
    vx: 0,
    vy: 0,
    hp: 100,
    energy: 100,
    score: 0,
    damageDealt: 0,
    damageTaken: 0,
    collisions: 0,
    abilitiesUsed: 0,
    peakSpeed: 0,
    lastInputSeq: 0,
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
  const chassisType = dbRobot?.chassisType || 'body_basic';
  const components = dbRobot?.components || [];
  const ability = resolveRobotAbility(chassisType, components);
  const loadout = resolveRobotLoadout(chassisType, components);
  p.robotId = dbRobot?.id || fallbackId;
  p.robotName = dbRobot?.name || fallbackName || 'DoomBot';
  p.chassisType = chassisType;
  p.components = components;
  p.appearance = dbRobot?.appearance;
  p.speedStat = dbRobot?.stats.speed ?? 50;
  p.accelStat = dbRobot?.stats.acceleration ?? dbRobot?.stats.speed ?? 50;
  p.durabilityStat = dbRobot?.stats.durability ?? 50;
  p.stabilityStat = dbRobot?.stats.stability ?? 50;
  p.weightStat = dbRobot?.stats.weight ?? 15;
  p.maxEnergy = Math.max(100, dbRobot?.stats.batteryCapacity ?? 180);
  p.sensorRange = dbRobot?.stats.sensorRange ?? 140;
  p.hasFrontArmor = components.some(
    (c) =>
      c.componentId === 'add_armor_plate' ||
      c.componentId === 'sensor_touch' ||
      c.componentId === 'add_plasma_shield' ||
      c.componentId === 'add_hydraulic_ram'
  );
  p.ability = ability;
  p.weapon = loadout.primary;
  p.secondaryWeapon = loadout.secondary;
  p.compiledProgram = dbRobot?.program?.compiled || FALLBACK_PROGRAM;
  p.ready = false;
  return p;
}

export function updateMpRoomSettings(
  room: MpRoomState,
  settings: { mode?: BattleMode; layout?: ArenaLayoutPreset; environment?: ArenaEnvironmentId }
): void {
  if (room.status !== 'lobby') return;
  if (settings.mode && ['last_standing', 'sumo', 'king_of_arena', 'capture_flag'].includes(settings.mode)) {
    room.mode = settings.mode;
  }
  if (settings.layout && ['standard', 'open_pit', 'hazard_cross'].includes(settings.layout)) {
    room.layout = settings.layout;
  }
  if (settings.environment) {
    room.environment = normalizeArenaEnvironment(settings.environment);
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
    if (!p.interpreter) {
      p.interpreter = new SafeRobotInterpreter(p.compiledProgram || FALLBACK_PROGRAM);
    }
  }
}

export function resetPlayerForMatch(p: MpPlayerState, slotIndex: 0 | 1): void {
  p.x = slotIndex === 0 ? SPAWN_P1.x : SPAWN_P2.x;
  p.y = slotIndex === 0 ? SPAWN_P1.y : SPAWN_P2.y;
  p.angle = slotIndex === 0 ? SPAWN_P1.angle : SPAWN_P2.angle;
  p.vx = 0;
  p.vy = 0;
  p.hp = 100;
  p.energy = 100;
  p.score = 0;
  p.damageDealt = 0;
  p.damageTaken = 0;
  p.collisions = 0;
  p.abilitiesUsed = 0;
  p.peakSpeed = 0;
  p.lastInputSeq = 0;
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
 * Reset all room state cleanly for a rematch, including projectiles, crates, and cooldowns.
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
  room.players.forEach((pl, idx) => {
    resetPlayerForMatch(pl, idx === 0 ? 0 : 1);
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
    projectiles: room.projectiles.map((pr) => ({
      x: Math.round(pr.x),
      y: Math.round(pr.y),
      angle: Math.round((Math.atan2(pr.vy, pr.vx) * 180) / Math.PI),
      kind: pr.kind || (pr.isHoming ? 'missile' : 'plasma'),
    })),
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
      energyEfficiency: Math.round(Math.min(100, Math.max(10, p.energy + (p.hp > 0 ? 15 : 0)))),
      lastInputSeq: p.lastInputSeq || 0,
    })),
  };
}

export function applyMpPlayerInput(
  room: MpRoomState,
  userId: string,
  payload: { throttle: number; turn: number; strafe?: number; boost?: boolean; aimAngle?: number; seq?: number }
): void {
  if (room.status !== 'running') return;
  const p = room.players.find((pl) => pl.userId === userId);
  if (!p || p.controlMode !== 'manual') return;
  p.inputThrottle = Math.max(-1, Math.min(1, Number(payload.throttle) || 0));
  p.inputTurn = Math.max(-1, Math.min(1, Number(payload.turn) || 0));
  p.inputStrafe = Math.max(-1, Math.min(1, Number(payload.strafe) || 0));
  p.inputBoost = Boolean(payload.boost);
  if (typeof payload.seq === 'number' && Number.isFinite(payload.seq) && payload.seq > (p.lastInputSeq || 0)) {
    p.lastInputSeq = Math.floor(payload.seq);
  }
  if (typeof payload.aimAngle === 'number' && Number.isFinite(payload.aimAngle)) {
    p.angle = clampAngleDelta(p.angle, payload.aimAngle, 35);
  }
}

function applyMpWeaponDamage(
  rawDamage: number,
  target: MpPlayerState,
  actor: MpPlayerState,
  armorPiercePct = 0,
  shieldBreakMult = 1,
  events?: MpMatchEvent[]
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

  const hitBearing = Math.abs(relativeBearingDeg(target.x, target.y, target.angle, actor.x, actor.y));
  const dirMult = hitBearing > 115 ? 1.35 : hitBearing >= 60 ? 1.15 : 1.0;

  const armorFactor = 1 - target.durabilityStat * 0.004 * (1 - armorPiercePct);
  let dmg = rawDamage * dirMult * armorFactor;
  if (target.ability.type === 'kinetic_brace' && target.abilityActiveSec > 0) {
    dmg *= Math.min(0.9, 0.5 * shieldBreakMult);
  }
  dmg = Math.max(4, dmg);
  target.hp = Math.max(0, target.hp - dmg);
  target.damageTaken += dmg;
  actor.damageDealt += dmg;
  actor.score += Math.round(dmg * 3);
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

  if (typeof options.aimAngle === 'number' && Number.isFinite(options.aimAngle) && actor.controlMode === 'manual') {
    // Limit manual click-aim turn rate per shot so bots cannot teleport-flip 180 degrees instantaneously
    actor.angle = clampAngleDelta(actor.angle, options.aimAngle, 65);
  }

  const isSecondary = Boolean(options.secondary);
  const wSpec = isSecondary && actor.secondaryWeapon ? actor.secondaryWeapon : actor.weapon;
  const cd = isSecondary ? actor.secondaryStrikeCooldownSec : actor.strikeCooldownSec;
  const effectiveCost = actor.overchargeSec > 0 ? 0 : wSpec.energyCost;
  if (cd > 0 || actor.energy < effectiveCost) return { ok: false, events };

  const coolFactor = actor.overchargeSec > 0 ? 0.65 : 1.0;
  if (isSecondary && actor.secondaryWeapon) actor.secondaryStrikeCooldownSec = wSpec.cooldownSec * coolFactor;
  else actor.strikeCooldownSec = wSpec.cooldownSec * coolFactor;
  actor.energy = Math.max(0, actor.energy - effectiveCost);

  const rad = (actor.angle * Math.PI) / 180;
  const ownerIndex: 0 | 1 = idx === 0 ? 0 : 1;
  const { pillars } = getArenaLayoutGeometry(room.mode, room.layout || 'standard');

  if (wSpec.recoilSpeed) {
    const massScale = 18 / Math.max(15, actor.weightStat);
    actor.vx -= Math.cos(rad) * wSpec.recoilSpeed * massScale;
    actor.vy -= Math.sin(rad) * wSpec.recoilSpeed * massScale;
  }

  if (wSpec.type === 'railgun_slug') {
    const startX = actor.x + Math.cos(rad) * 28;
    const startY = actor.y + Math.sin(rad) * 28;
    const rayEndX = actor.x + Math.cos(rad) * wSpec.rangePx;
    const rayEndY = actor.y + Math.sin(rad) * wSpec.rangePx;
    const los = segmentBlockedByPillar(startX, startY, rayEndX, rayEndY, pillars, 2);
    const dist = Math.hypot(target.x - actor.x, target.y - actor.y);
    const bearing = Math.abs(relativeBearingDeg(actor.x, actor.y, actor.angle, target.x, target.y));
    const targetBlocked = segmentBlockedByPillar(startX, startY, target.x, target.y, pillars, 2);
    const hitEnemy = dist <= wSpec.rangePx && bearing <= 11 && !targetBlocked.blocked;
    const endX = hitEnemy ? target.x : los.hitX;
    const endY = hitEnemy ? target.y : los.hitY;
    events.push({
      type: 'railgun',
      x: Math.round(startX),
      y: Math.round(startY),
      x2: Math.round(endX),
      y2: Math.round(endY),
      color: 0xe879f9,
    });
    if (hitEnemy) {
      const dmg = applyMpWeaponDamage(wSpec.baseDamage, target, actor, wSpec.armorPiercePct ?? 0.65, wSpec.shieldBreakMult ?? 1.5, events);
      if (dmg > 0) {
        target.vx += Math.cos(rad) * 260 * wSpec.knockbackMult;
        target.vy += Math.sin(rad) * 260 * wSpec.knockbackMult;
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
    const perpX = -Math.sin(rad);
    const perpY = Math.cos(rad);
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
        ownerIndex,
        x: actor.x + Math.cos(rad) * 28 + perpX * shot.latOffset,
        y: actor.y + Math.sin(rad) * 28 + perpY * shot.latOffset,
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
    events.push({ type: 'laser', x: Math.round(actor.x + Math.cos(rad) * 28), y: Math.round(actor.y + Math.sin(rad) * 28) });
    return { ok: true, events };
  }

  if (wSpec.type === 'arc_emitter') {
    const startX = actor.x + Math.cos(rad) * 28;
    const startY = actor.y + Math.sin(rad) * 28;
    const dist = Math.hypot(target.x - actor.x, target.y - actor.y);
    const bearing = Math.abs(relativeBearingDeg(actor.x, actor.y, actor.angle, target.x, target.y));
    const los = segmentBlockedByPillar(startX, startY, target.x, target.y, pillars, 2);
    const hitArc = dist <= wSpec.rangePx && bearing <= 64 && !los.blocked;
    const endX = hitArc ? target.x : actor.x + Math.cos(rad) * wSpec.rangePx;
    const endY = hitArc ? target.y : actor.y + Math.sin(rad) * wSpec.rangePx;
    events.push({
      type: 'arc',
      x: Math.round(startX),
      y: Math.round(startY),
      x2: Math.round(endX),
      y2: Math.round(endY),
      color: 0x22d3ee,
    });
    if (hitArc) {
      const dmg = applyMpWeaponDamage(wSpec.baseDamage, target, actor, 0.25, wSpec.shieldBreakMult ?? 1.25, events);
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
      x: Math.round(actor.x + Math.cos(rad) * 30),
      y: Math.round(actor.y + Math.sin(rad) * 30),
      label: 'SEISMIC SMASH',
    });
    const dx = target.x - actor.x;
    const dy = target.y - actor.y;
    const dist = Math.hypot(dx, dy);
    if (dist <= wSpec.rangePx) {
      const frontBonus = Math.abs(relativeBearingDeg(actor.x, actor.y, actor.angle, target.x, target.y)) <= 55 ? 1.18 : 1;
      const dmg = applyMpWeaponDamage((wSpec.baseDamage + actor.weightStat * 0.22) * frontBonus, target, actor, 0.15, 1, events);
      if (dmg > 0) {
        const nx = dx / Math.max(1, dist);
        const ny = dy / Math.max(1, dist);
        const massScale = 22 / Math.max(14, target.weightStat);
        target.vx = nx * 360 * wSpec.knockbackMult * massScale;
        target.vy = ny * 360 * wSpec.knockbackMult * massScale;
        target.knockbackLockSec = 0.32;
        target.angularVel += (Math.random() > 0.5 ? 1 : -1) * 260;
        events.push({ type: 'collision', x: Math.round(target.x), y: Math.round(target.y), label: `SMASH -${Math.round(dmg)}` });
      }
    }
    return { ok: true, events };
  }

  if (wSpec.type === 'flame_sweep') {
    events.push({ type: 'flame', x: Math.round(actor.x), y: Math.round(actor.y), angle: Math.round(actor.angle) });
    const dist = Math.hypot(target.x - actor.x, target.y - actor.y);
    const bearing = Math.abs(relativeBearingDeg(actor.x, actor.y, actor.angle, target.x, target.y));
    if (dist <= wSpec.rangePx && bearing <= 55 && !segmentBlockedByPillar(actor.x, actor.y, target.x, target.y, pillars, 2).blocked) {
      const dmg = applyMpWeaponDamage(wSpec.baseDamage, target, actor, 0.2, 0.9, events);
      if (dmg > 0) {
        target.burnSec = 3.5;
        target.energy = Math.max(0, target.energy - 8);
        events.push({ type: 'collision', x: Math.round(target.x), y: Math.round(target.y), label: `BURN -${Math.round(dmg)}` });
      }
    }
    return { ok: true, events };
  }

  const lungeSpd = wSpec.type === 'piston_ram' ? 420 : 335;
  actor.vx = Math.cos(rad) * lungeSpd;
  actor.vy = Math.sin(rad) * lungeSpd;
  actor.knockbackLockSec = 0.16;
  events.push({
    type: 'strike',
    x: Math.round(actor.x + Math.cos(rad) * 32),
    y: Math.round(actor.y + Math.sin(rad) * 32),
    color: wSpec.type === 'piston_ram' ? 0x94a3b8 : 0xfbbf24,
  });

  const dx = target.x - actor.x;
  const dy = target.y - actor.y;
  const dist = Math.hypot(dx, dy);
  const bearing = Math.abs(relativeBearingDeg(actor.x, actor.y, actor.angle, target.x, target.y));
  if (dist <= wSpec.rangePx && bearing <= 72) {
    const nx = dx / Math.max(1, dist);
    const ny = dy / Math.max(1, dist);
    const closingSpeed = Math.max(0, (actor.vx - target.vx) * nx + (actor.vy - target.vy) * ny);
    const ramBonus = wSpec.type === 'piston_ram' ? closingSpeed * 0.032 : 0;
    const dmg = applyMpWeaponDamage(wSpec.baseDamage + actor.weightStat * 0.2 + ramBonus, target, actor, wSpec.armorPiercePct ?? 0, 1, events);
    if (dmg > 0) {
      const massScale = Math.max(0.6, Math.min(1.5, actor.weightStat / Math.max(14, target.weightStat)));
      target.vx = nx * 350 * wSpec.knockbackMult * massScale;
      target.vy = ny * 350 * wSpec.knockbackMult * massScale;
      target.knockbackLockSec = wSpec.type === 'piston_ram' ? 0.32 : 0.24;
      target.angularVel += bearing * 4.5;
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

  if (actor.abilityCooldownSec > 0 || actor.energy < actor.ability.energyCost) return { ok: false, events };
  actor.energy = Math.max(0, actor.energy - actor.ability.energyCost);
  actor.abilityCooldownSec = actor.ability.cooldownSec;
  actor.abilityActiveSec = actor.ability.durationSec;
  actor.abilitiesUsed += 1;

  if (actor.ability.type === 'overdrive_dash') {
    const rad = (actor.angle * Math.PI) / 180;
    actor.vx = Math.cos(rad) * 440;
    actor.vy = Math.sin(rad) * 440;
    actor.knockbackLockSec = 0.22;
  } else if (actor.ability.type === 'emp_pulse') {
    const dist = Math.hypot(target.x - actor.x, target.y - actor.y);
    if (dist <= 175) {
      target.empSlowSec = actor.ability.durationSec;
      target.energy = Math.max(0, target.energy - 18);
    }
  } else if (actor.ability.type === 'kinetic_brace') {
    actor.parryWindowSec = 0.28;
  }

  room.logs.push(`${actor.username} activated ${actor.ability.label}!`);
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
  dt = 0.05
): { events: MpMatchEvent[]; finished: boolean; winnerIndex: number; winnerName: string } {
  const events: MpMatchEvent[] = [];
  const [p1, p2] = room.players;
  if (!p1 || !p2) {
    return { events, finished: false, winnerIndex: -1, winnerName: 'Draw' };
  }

  room.elapsedSec += dt;
  if (room.collisionCooldown > 0) room.collisionCooldown = Math.max(0, room.collisionCooldown - dt);

  const { pillars, pads, saws, flippers, pulverizers } = getArenaLayoutGeometry(room.mode, room.layout || 'standard');
  const distToEnemy = Math.hypot(p2.x - p1.x, p2.y - p1.y);

  for (let i = 0; i < 2; i++) {
    const p = room.players[i];
    const opp = room.players[1 - i];
    if (p.abilityCooldownSec > 0) p.abilityCooldownSec = Math.max(0, p.abilityCooldownSec - dt);
    if (p.abilityActiveSec > 0) p.abilityActiveSec = Math.max(0, p.abilityActiveSec - dt);
    if (p.strikeCooldownSec > 0) p.strikeCooldownSec = Math.max(0, p.strikeCooldownSec - dt);
    if (p.secondaryStrikeCooldownSec > 0) p.secondaryStrikeCooldownSec = Math.max(0, p.secondaryStrikeCooldownSec - dt);
    if (p.contactSawCooldownSec > 0) p.contactSawCooldownSec = Math.max(0, p.contactSawCooldownSec - dt);
    if (p.sawCooldownSec > 0) p.sawCooldownSec = Math.max(0, p.sawCooldownSec - dt);
    if (p.flipperCooldownSec > 0) p.flipperCooldownSec = Math.max(0, p.flipperCooldownSec - dt);
    if (p.wallSlamCooldownSec > 0) p.wallSlamCooldownSec = Math.max(0, p.wallSlamCooldownSec - dt);
    if (p.empSlowSec > 0) p.empSlowSec = Math.max(0, p.empSlowSec - dt);
    if (p.knockbackLockSec > 0) p.knockbackLockSec = Math.max(0, p.knockbackLockSec - dt);
    if (p.parryWindowSec > 0) p.parryWindowSec = Math.max(0, p.parryWindowSec - dt);
    if (p.overchargeSec > 0) p.overchargeSec = Math.max(0, p.overchargeSec - dt);
    if (p.pulverizerCooldownSec > 0) p.pulverizerCooldownSec = Math.max(0, p.pulverizerCooldownSec - dt);
    if (p.burnSec > 0) {
      p.burnSec = Math.max(0, p.burnSec - dt);
      const burnDmg = 3.2 * dt;
      p.hp = Math.max(0, p.hp - burnDmg);
      p.damageTaken += burnDmg;
      opp.damageDealt += burnDmg;
    }

    let throttle = p.inputThrottle;
    let strafe = p.inputStrafe;
    let speedCap = 100;
    p.boosting = false;

    if (p.controlMode === 'autonomous' && p.interpreter) {
      const out = p.interpreter.step(dt, {
        distancePx: distToEnemy,
        obstacleDetected: distToEnemy < p.sensorRange,
        touchActivated: distToEnemy < 58,
        batteryPct: p.energy,
        enemyDistancePx: distToEnemy,
        enemyAngleDeg: relativeBearingDeg(p.x, p.y, p.angle, opp.x, opp.y),
        selfHpPct: p.hp,
        arenaCenterDistPx: Math.hypot(p.x - ARENA_CENTER_X, p.y - ARENA_CENTER_Y),
        abilityReady: p.abilityCooldownSec <= 0 && p.energy >= p.ability.energyCost,
      });
      throttle = out.throttle;
      strafe = out.strafe || 0;
      speedCap = out.speedCapPct;
      if (out.turnDeltaDeg !== 0) p.angle += out.turnDeltaDeg;
      if (out.activateAbility) events.push(...triggerMpAbility(room, p.userId).events);
      if (out.performStrike) events.push(...performMpAttack(room, p.userId).events);
    } else {
      const turnRate = p.inputBoost || p.overchargeSec > 0 ? 240 : 200;
      p.angle += p.inputTurn * turnRate * dt;
      if (
        (p.overchargeSec > 0 || (p.inputBoost && !p.brownout && p.energy > 4)) &&
        (Math.abs(throttle) > 0 || Math.abs(strafe) > 0)
      ) {
        p.boosting = true;
        if (p.overchargeSec <= 0) p.energy = Math.max(0, p.energy - 8 * dt);
      }
    }

    const envId = normalizeArenaEnvironment(room.environment);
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
      p.damageTaken += wallSlamDmg;
      opp.damageDealt += wallSlamDmg;
      opp.score += wallSlamDmg * 4;
      events.push({ type: 'collision', x: Math.round(p.x), y: Math.round(p.y), label: `WALL SLAM -${wallSlamDmg}` });
    }

    if (p.sawCooldownSec <= 0) {
      for (const s of saws) {
        const sdx = p.x - s.x;
        const sdy = p.y - s.y;
        const sdist = Math.hypot(sdx, sdy);
        if (sdist <= s.r + 18) {
          p.sawCooldownSec = 0.6;
          p.hp = Math.max(0, p.hp - 9);
          p.damageTaken += 9;
          opp.damageDealt += 9;
          opp.score += 40;
          const nx = sdx / Math.max(1, sdist);
          const ny = sdy / Math.max(1, sdist);
          p.vx = nx * 240;
          p.vy = ny * 240;
          p.knockbackLockSec = 0.16;
          events.push({ type: 'collision', x: s.x, y: s.y, label: 'KILLSAW -9' });
          break;
        }
      }
    }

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
          const opp = room.players[1 - bi];
          if (Math.hypot(tgt.x - pv.x, tgt.y - pv.y) <= pv.r + 18) {
            const pDmg = 16 * (1 - tgt.durabilityStat * 0.003);
            tgt.hp = Math.max(0, tgt.hp - pDmg);
            tgt.damageTaken += pDmg;
            opp.damageDealt += pDmg;
            opp.score += 65;
            const kAng = Math.atan2(ARENA_CENTER_Y - pv.y, ARENA_CENTER_X - pv.x);
            tgt.vx = Math.cos(kAng) * 260;
            tgt.vy = Math.sin(kAng) * 260;
            tgt.knockbackLockSec = 0.28;
            events.push({ type: 'collision', x: Math.round(tgt.x), y: Math.round(tgt.y), label: `PULVERIZED -${Math.round(pDmg)}` });
          }
        }
      }
    } else if (st.cooldownSec <= 0) {
      const triggered = room.players.some((tgt) => Math.hypot(tgt.x - pv.x, tgt.y - pv.y) <= pv.r + 16);
      if (triggered) {
        st.armingSec = 0.45;
        events.push({ type: 'pulverizer_arm', x: pv.x, y: pv.y, label: 'CRUSHER!' });
      }
    }
  }

  // Overgrown Ruin Pressure-Plate Kinetic Shock Traps
  if (normalizeArenaEnvironment(room.environment) === 'overgrown_ruin' && room.envPlates?.length) {
    const plateOutcome = stepPressurePlates(room.envPlates, [p1, p2], dt);
    for (const ap of plateOutcome.armedPlates) {
      events.push({ type: 'plate_arm', x: ap.x, y: ap.y, label: 'TRAP ARMED!' });
    }
    for (const tp of plateOutcome.triggeredPlates) {
      events.push({ type: 'plate_trigger', x: tp.plate.x, y: tp.plate.y });
      for (const h of tp.hits) {
        const tgt = room.players[h.botIndex];
        const opp = room.players[1 - h.botIndex];
        tgt.damageTaken += h.dmg;
        opp.damageDealt += h.dmg;
        opp.score += 55;
        events.push({ type: 'collision', x: Math.round(tgt.x), y: Math.round(tgt.y), label: `SHOCK TRAP -${h.dmg}` });
      }
    }
  }

  const cargoPods = getEnvCargoPods(normalizeArenaEnvironment(room.environment), room.mode, room.elapsedSec);
  const magPylons = getEnvMagnetPylons(normalizeArenaEnvironment(room.environment), room.mode, room.layout || 'standard');

  for (let i = room.projectiles.length - 1; i >= 0; i--) {
    const pr = room.projectiles[i];
    const target = room.players[1 - pr.ownerIndex];
    const attacker = room.players[pr.ownerIndex];

    if (pr.isHoming) {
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

    pr.lifeSec -= dt;
    pr.x += pr.vx * dt;
    pr.y += pr.vy * dt;
    let rm = pr.lifeSec <= 0 || pr.x < 18 || pr.x > ARENA_WIDTH - 18 || pr.y < 18 || pr.y > ARENA_HEIGHT - 18;
    let hitPillar = false;
    if (!rm) {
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
    const directHit = !rm && Math.hypot(pr.x - target.x, pr.y - target.y) <= 28;
    if (directHit || (pr.splashRadius && (rm || hitPillar))) {
      const distToTarget = Math.hypot(pr.x - target.x, pr.y - target.y);
      if (directHit) {
        const dmg = applyMpWeaponDamage(pr.damage, target, attacker, pr.armorPiercePct ?? 0, pr.shieldBreakMult ?? 1, events);
        if (dmg > 0 && pr.knockbackMult && pr.knockbackMult >= 0.5) {
          const spdMag = Math.max(1, Math.hypot(pr.vx, pr.vy));
          target.vx += (pr.vx / spdMag) * 230 * pr.knockbackMult;
          target.vy += (pr.vy / spdMag) * 230 * pr.knockbackMult;
        }
        if (dmg > 0) {
          events.push({ type: 'collision', x: Math.round(target.x), y: Math.round(target.y), label: `${pr.label || 'LASER'} -${Math.round(dmg)}` });
        }
        rm = true;
      } else if (pr.splashRadius && distToTarget <= pr.splashRadius) {
        const falloff = Math.max(0.35, 1 - (distToTarget / pr.splashRadius) * 0.55);
        const dmg = applyMpWeaponDamage(pr.damage * falloff, target, attacker, 0, 1, events);
        if (dmg > 0) {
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
      room.repairCrate = {
        x: CRATE_SPAWN_BOUNDS.minX + Math.random() * CRATE_SPAWN_BOUNDS.width,
        y: CRATE_SPAWN_BOUNDS.minY + Math.random() * CRATE_SPAWN_BOUNDS.height,
        kind,
      };
      room.logs.push(kind === 'overcharge' ? 'Overcharge Core dropped in the pit!' : 'Nano-Repair Crate dropped in the pit!');
    }
  } else {
    for (const p of room.players) {
      if (Math.hypot(p.x - room.repairCrate.x, p.y - room.repairCrate.y) < 32) {
        if (room.repairCrate.kind === 'overcharge') {
          p.overchargeSec = 4.5;
          p.strikeCooldownSec = 0;
          p.secondaryStrikeCooldownSec = 0;
          p.energy = Math.min(100, p.energy + 35);
          events.push({
            type: 'overcharge',
            x: Math.round(room.repairCrate.x),
            y: Math.round(room.repairCrate.y),
            label: 'OVERCHARGE 4.5s!',
          });
        } else {
          p.hp = Math.min(100, p.hp + 18);
          p.energy = Math.min(100, p.energy + 30);
          events.push({
            type: 'capture',
            x: Math.round(room.repairCrate.x),
            y: Math.round(room.repairCrate.y),
            label: '+18 HP / +30 ENR',
          });
        }
        room.repairCrate = null;
        break;
      }
    }
  }

  for (let i = 0; i < 2; i++) {
    const sawBot = room.players[i];
    const prey = room.players[1 - i];
    const hasSpinner = sawBot.weapon.type === 'kinetic_spinner' || sawBot.secondaryWeapon?.type === 'kinetic_spinner';
    if (!hasSpinner || sawBot.contactSawCooldownSec > 0) continue;
    const sDist = Math.hypot(prey.x - sawBot.x, prey.y - sawBot.y);
    const sBear = Math.abs(relativeBearingDeg(sawBot.x, sawBot.y, sawBot.angle, prey.x, prey.y));
    if (sDist <= 62 && sBear <= 58) {
      sawBot.contactSawCooldownSec = 0.24;
      const sawDmg = applyMpWeaponDamage(4.2, prey, sawBot, 0.1, 1, events);
      if (sawDmg > 0) {
        events.push({ type: 'collision', x: Math.round(prey.x), y: Math.round(prey.y), label: `SHRED -${Math.round(sawDmg)}` });
      }
    }
  }

  const col = resolveBotToBotCollision(p1, p2, room.collisionCooldown <= 0);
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
    room.logs.push('SUDDEN DEATH ACTIVE!');
  }

  if (room.mode === 'king_of_arena') {
    for (const p of room.players) {
      if (Math.hypot(p.x - ARENA_CENTER_X, p.y - ARENA_CENTER_Y) < KING_ZONE_RADIUS) p.score += 26 * dt;
    }
  } else if (room.mode === 'capture_flag') {
    if (!p1.hasFlag && !p2.hasFlag) {
      if (Math.hypot(p1.x - room.flagPos.x, p1.y - room.flagPos.y) < 36) {
        p1.hasFlag = true;
        room.logs.push(`${p1.username} grabbed the energy flag!`);
        events.push({ type: 'capture', x: Math.round(p1.x), y: Math.round(p1.y), label: 'FLAG TAKEN' });
      } else if (Math.hypot(p2.x - room.flagPos.x, p2.y - room.flagPos.y) < 36) {
        p2.hasFlag = true;
        room.logs.push(`${p2.username} grabbed the energy flag!`);
        events.push({ type: 'capture', x: Math.round(p2.x), y: Math.round(p2.y), label: 'FLAG TAKEN' });
      }
    }
    if (p1.hasFlag) {
      room.flagPos = { x: p1.x, y: p1.y };
      if (p1.x < CTF_CAPTURE_X_MIN) {
        p1.score += 250;
        p1.hasFlag = false;
        room.flagPos = { x: ARENA_CENTER_X, y: ARENA_CENTER_Y };
        room.logs.push(`${p1.username} scored a Flag Capture!`);
        events.push({ type: 'capture', x: CTF_CAPTURE_X_MIN, y: ARENA_CENTER_Y, label: '+250 CAPTURE!' });
      }
    } else if (p2.hasFlag) {
      room.flagPos = { x: p2.x, y: p2.y };
      if (p2.x > CTF_CAPTURE_X_MAX) {
        p2.score += 250;
        p2.hasFlag = false;
        room.flagPos = { x: ARENA_CENTER_X, y: ARENA_CENTER_Y };
        room.logs.push(`${p2.username} scored a Flag Capture!`);
        events.push({ type: 'capture', x: CTF_CAPTURE_X_MAX, y: ARENA_CENTER_Y, label: '+250 CAPTURE!' });
      }
    }
  } else if (room.mode === 'last_standing' && room.suddenDeath) {
    const shrink = (ARENA_SUDDEN_DEATH_SEC - remaining) * LAST_STANDING_SD_SHRINK_PER_SEC;
    const minX = 16 + shrink;
    const maxX = ARENA_WIDTH - 16 - shrink;
    const minY = 16 + shrink * 0.55;
    const maxY = ARENA_HEIGHT - 16 - shrink * 0.55;
    for (const p of room.players) {
      if (p.x < minX || p.x > maxX || p.y < minY || p.y > maxY) {
        p.hp = Math.max(0, p.hp - 16 * dt);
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
    if (d1 > room.sumoRadius + 4) {
      p1.hp = 0;
      p2.score += 300;
      winnerIndex = 1;
      finished = true;
    } else if (d2 > room.sumoRadius + 4) {
      p2.hp = 0;
      p1.score += 300;
      winnerIndex = 0;
      finished = true;
    }
  }

  if (p1.hp <= 0 || p2.hp <= 0 || room.elapsedSec >= ARENA_TIME_LIMIT_SEC) {
    finished = true;
    if (winnerIndex === -1) {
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
    room.logs.push(`Match Complete! Winner: ${winnerName}`);
  }

  return { events, finished, winnerIndex, winnerName };
}

export function computeEloDeltas(elo0: number, elo1: number, winnerIndex: number): [number, number] {
  const exp0 = 1 / (1 + Math.pow(10, (elo1 - elo0) / 400));
  const score0 = winnerIndex === 0 ? 1 : winnerIndex === 1 ? 0 : 0.5;
  const delta0 = Math.round(32 * (score0 - exp0));
  return [delta0, -delta0];
}
