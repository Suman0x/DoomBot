import {
  ARENA_HEIGHT,
  ARENA_WALL_MARGIN,
  ARENA_WIDTH,
  ArenaIcePoolSpec,
  ArenaMagnetPylonSpec,
  ArenaPadSpec,
  ArenaPillarSpec,
  BOT_COLLISION_DIAMETER,
  BOT_COLLISION_RADIUS,
  getEnvCargoPods,
  getEnvIcePools,
  getEnvMagnetPylons,
} from '../constants/arena';
import { ArenaEnvironmentId, ArenaLayoutPreset, BattleMode, EnvBreakableBarrierSnapshot, EnvPressurePlateSnapshot } from '../types';
import { AbilitySpec } from './battleHelpers';

const icePoolCache = new Map<string, readonly ArenaIcePoolSpec[]>();
const magnetPylonCache = new Map<string, readonly ArenaMagnetPylonSpec[]>();

function getCachedIcePools(env: ArenaEnvironmentId, mode: BattleMode): readonly ArenaIcePoolSpec[] {
  const key = `${env}|${mode}`;
  let cached = icePoolCache.get(key);
  if (!cached) {
    cached = getEnvIcePools(env, mode);
    icePoolCache.set(key, cached);
  }
  return cached;
}

function getCachedMagnetPylons(
  env: ArenaEnvironmentId,
  mode: BattleMode,
  layout: ArenaLayoutPreset
): readonly ArenaMagnetPylonSpec[] {
  const key = `${env}|${mode}|${layout}`;
  let cached = magnetPylonCache.get(key);
  if (!cached) {
    cached = getEnvMagnetPylons(env, mode, layout);
    magnetPylonCache.set(key, cached);
  }
  return cached;
}

function clampBotToArena(b: Pick<KinematicBotState, 'x' | 'y'>): void {
  if (b.x < ARENA_WALL_MARGIN) b.x = ARENA_WALL_MARGIN;
  else if (b.x > ARENA_WIDTH - ARENA_WALL_MARGIN) b.x = ARENA_WIDTH - ARENA_WALL_MARGIN;
  if (b.y < ARENA_WALL_MARGIN) b.y = ARENA_WALL_MARGIN;
  else if (b.y > ARENA_HEIGHT - ARENA_WALL_MARGIN) b.y = ARENA_HEIGHT - ARENA_WALL_MARGIN;
}

function safeArmorFactor(durabilityStat: number, scale: number, minFactor = 0.45): number {
  const d = Number.isFinite(durabilityStat) ? Math.max(0, Math.min(100, durabilityStat)) : 50;
  return Math.max(minFactor, 1 - d * scale);
}

export interface KinematicBotState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  angularVel: number;
  hp: number;
  energy: number;
  maxEnergy: number;
  speedStat: number;
  accelStat: number;
  durabilityStat: number;
  stabilityStat: number;
  weightStat: number;
  hasFrontArmor: boolean;
  ability: AbilitySpec;
  abilityActiveSec: number;
  empSlowSec: number;
  frostSlowSec?: number;
  energyRegenMult?: number;
  solarEnergyPerSec?: number;
  strafeMult?: number;
  boostSpeedMult?: number;
  wallSlamMult?: number;
  knockbackLockSec: number;
  parryWindowSec: number;
  wallSlamCooldownSec: number;
  brownout: boolean;
  boosting: boolean;
}

export function relativeBearingDeg(
  fromX: number,
  fromY: number,
  facingDeg: number,
  toX: number,
  toY: number
): number {
  const targetDeg = (Math.atan2(toY - fromY, toX - fromX) * 180) / Math.PI;
  let diff = (targetDeg - facingDeg) % 360;
  if (diff > 180) diff -= 360;
  if (diff < -180) diff += 360;
  return diff;
}

export function clampAngleDelta(currentDeg: number, targetDeg: number, maxStepDeg: number): number {
  let diff = (targetDeg - currentDeg) % 360;
  if (diff > 180) diff -= 360;
  if (diff < -180) diff += 360;
  const next = Math.abs(diff) <= maxStepDeg ? targetDeg : currentDeg + Math.sign(diff) * maxStepDeg;
  let wrapped = next % 360;
  if (wrapped > 180) wrapped -= 360;
  if (wrapped < -180) wrapped += 360;
  return wrapped;
}

export function segmentBlockedByPillar(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  pillars: ArenaPillarSpec[],
  pad = 2
): { blocked: boolean; hitX: number; hitY: number } {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-4) return { blocked: false, hitX: x2, hitY: y2 };
  let bestT = 1;
  let blocked = false;
  for (const pil of pillars) {
    const t = Math.max(0, Math.min(1, ((pil.x - x1) * dx + (pil.y - y1) * dy) / lenSq));
    const cx = x1 + dx * t;
    const cy = y1 + dy * t;
    if (Math.hypot(pil.x - cx, pil.y - cy) <= pil.r + pad && t < bestT) {
      bestT = t;
      blocked = true;
    }
  }
  return { blocked, hitX: x1 + dx * bestT, hitY: y1 + dy * bestT };
}

export interface KinematicsEnvContext {
  environment: ArenaEnvironmentId;
  mode: BattleMode;
  layout: ArenaLayoutPreset;
  elapsedSec: number;
  barriers?: EnvBreakableBarrierSnapshot[];
}

export function integrateBotKinematics(
  b: KinematicBotState,
  input: { throttle: number; strafe: number; speedCapPct: number },
  dt: number,
  pillars: ArenaPillarSpec[],
  pads: ArenaPadSpec[],
  envCtx?: KinematicsEnvContext
): { wallSlamDmg: number; inCryoPool: boolean; brokenBarriers: EnvBreakableBarrierSnapshot[] } {
  const { throttle, strafe, speedCapPct } = input;
  const env = envCtx?.environment || 'battlebox';
  const brokenBarriers: EnvBreakableBarrierSnapshot[] = [];

  if (b.energy <= 0.5) b.brownout = true;
  else if (b.energy > 18) b.brownout = false;

  const drainScale = 160 / Math.max(100, b.maxEnergy);
  const regenMult = b.energyRegenMult ?? 1.0;
  if (b.solarEnergyPerSec && b.solarEnergyPerSec > 0) {
    b.energy = Math.min(100, b.energy + b.solarEnergyPerSec * dt);
  }
  if (Math.abs(throttle) > 0.05 || Math.abs(strafe) > 0.05) {
    b.energy = Math.max(0, b.energy - (Math.abs(throttle) + Math.abs(strafe) * 0.6) * 2.0 * drainScale * dt);
    if (regenMult > 1.0) {
      b.energy = Math.min(100, b.energy + 2.4 * (regenMult - 1.0) * dt);
    }
  } else {
    b.energy = Math.min(100, b.energy + 4.0 * regenMult * dt);
  }

  let mult = speedCapPct / 100;
  if (b.brownout) mult *= 0.45;
  if (b.empSlowSec > 0) mult *= 0.48;
  if (b.frostSlowSec && b.frostSlowSec > 0) mult *= 0.55;
  if (b.boosting) mult *= 1.42 * (b.boostSpeedMult ?? 1.0);
  if (b.ability.type === 'overdrive_dash' && b.abilityActiveSec > 0) mult *= 1.55;

  const inCryoPool =
    env === 'cryo_vault' &&
    Boolean(envCtx) &&
    getCachedIcePools('cryo_vault', envCtx!.mode).some((pool) => Math.hypot(b.x - pool.x, b.y - pool.y) <= pool.r);

  if (inCryoPool) mult *= 1.12;

  if (Math.abs(b.angularVel) > 0.5) {
    b.angle += b.angularVel * dt;
    b.angularVel *= Math.exp((inCryoPool ? -3.2 : -8.5) * dt);
  } else {
    b.angularVel = 0;
  }

  const rad = (b.angle * Math.PI) / 180;
  const fwdX = Math.cos(rad);
  const fwdY = Math.sin(rad);
  const perpX = -fwdY;
  const perpY = fwdX;
  const maxSpd = (138 + b.speedStat * 2.15) * mult;

  const fwdGripMult = inCryoPool ? 0.34 : env === 'overgrown_ruin' ? 1.08 : 1.0;
  const latGripMult = inCryoPool ? 0.14 : env === 'orbital_deck' ? 0.72 : env === 'overgrown_ruin' ? 1.08 : 1.0;

  if (b.knockbackLockSec <= 0) {
    const desiredFwd = throttle * maxSpd;
    const desiredLat = strafe * maxSpd * (b.strafeMult ?? 1.0);
    const curFwd = b.vx * fwdX + b.vy * fwdY;
    const curLat = b.vx * perpX + b.vy * perpY;
    const fwdGrip = Math.min(1, (5.8 + b.accelStat * 0.09) * fwdGripMult * dt);
    const latGrip = Math.min(1, (4.2 + b.stabilityStat * 0.11) * latGripMult * dt);
    const nextFwd = curFwd + (desiredFwd - curFwd) * fwdGrip;
    const nextLat = curLat + (desiredLat - curLat) * latGrip;
    b.vx = fwdX * nextFwd + perpX * nextLat;
    b.vy = fwdY * nextFwd + perpY * nextLat;
  } else {
    const decay = inCryoPool ? 0.962 : env === 'orbital_deck' ? 0.945 : 0.92;
    b.vx *= Math.pow(decay, dt * 60);
    b.vy *= Math.pow(decay, dt * 60);
  }

  // Orbital Deck Magnetic Tether Pylons: smooth inward pull + tangential slingshot
  if (env === 'orbital_deck' && envCtx) {
    const magPylons = getCachedMagnetPylons('orbital_deck', envCtx.mode, envCtx.layout);
    for (const mag of magPylons) {
      const mdx = mag.x - b.x;
      const mdy = mag.y - b.y;
      const mdist = Math.hypot(mdx, mdy);
      if (mdist < mag.pullRadius && mdist > 1) {
        const strength = (1 - mdist / mag.pullRadius) * (0.75 + 0.35 * Math.sin(envCtx.elapsedSec * 1.6));
        const nx = mdx / mdist;
        const ny = mdy / mdist;
        const massScale = 22 / Math.max(14, b.weightStat);
        b.vx += (nx * 145 + -ny * mag.polarity * 115) * strength * massScale * dt;
        b.vy += (ny * 145 + nx * mag.polarity * 115) * strength * massScale * dt;
      }
      // Solid pylon core collision
      const coreMinR = mag.coreRadius + BOT_COLLISION_RADIUS;
      if (mdist < coreMinR) {
        const nx = mdist > 0.01 ? -mdx / mdist : 1;
        const ny = mdist > 0.01 ? -mdy / mdist : 0;
        b.x = mag.x + nx * coreMinR;
        b.y = mag.y + ny * coreMinR;
        const vn = b.vx * nx + b.vy * ny;
        if (vn < 0) {
          b.vx -= 1.5 * vn * nx;
          b.vy -= 1.5 * vn * ny;
        }
      }
    }
  }

  const minBound = ARENA_WALL_MARGIN;
  const maxBoundX = ARENA_WIDTH - ARENA_WALL_MARGIN;
  const maxBoundY = ARENA_HEIGHT - ARENA_WALL_MARGIN;

  let nextX = b.x + b.vx * dt;
  let nextY = b.y + b.vy * dt;
  let wallImpactSpeed = 0;

  if (nextX < minBound) {
    nextX = minBound;
    if (b.vx < 0) {
      wallImpactSpeed = Math.max(wallImpactSpeed, Math.abs(b.vx));
      b.vx = -b.vx * 0.48;
    }
  } else if (nextX > maxBoundX) {
    nextX = maxBoundX;
    if (b.vx > 0) {
      wallImpactSpeed = Math.max(wallImpactSpeed, Math.abs(b.vx));
      b.vx = -b.vx * 0.48;
    }
  }

  if (nextY < minBound) {
    nextY = minBound;
    if (b.vy < 0) {
      wallImpactSpeed = Math.max(wallImpactSpeed, Math.abs(b.vy));
      b.vy = -b.vy * 0.48;
    }
  } else if (nextY > maxBoundY) {
    nextY = maxBoundY;
    if (b.vy > 0) {
      wallImpactSpeed = Math.max(wallImpactSpeed, Math.abs(b.vy));
      b.vy = -b.vy * 0.48;
    }
  }

  b.x = nextX;
  b.y = nextY;

  let wallSlamDmg = 0;
  if (
    wallImpactSpeed >= 20 &&
    (b.knockbackLockSec > 0 || wallImpactSpeed > 185) &&
    b.wallSlamCooldownSec <= 0
  ) {
    const slamEdge = minBound + 8;
    if (b.x <= slamEdge || b.x >= ARENA_WIDTH - slamEdge || b.y <= slamEdge || b.y >= ARENA_HEIGHT - slamEdge) {
      b.wallSlamCooldownSec = 0.7;
      const isParrying = b.ability.type === 'kinetic_brace' && b.parryWindowSec > 0;
      if (!isParrying) {
        const armorFactor = safeArmorFactor(b.durabilityStat, 0.004, 0.45);
        let dmg = (5 + wallImpactSpeed * 0.025) * armorFactor;
        if (b.ability.type === 'kinetic_brace' && b.abilityActiveSec > 0) dmg *= 0.5;
        dmg *= b.wallSlamMult ?? 1.0;
        wallSlamDmg = Math.max(1, Math.min(14, Math.round(dmg)));
        b.hp = Math.max(0, b.hp - wallSlamDmg);
      }
    }
  }

  for (const pil of pillars) {
    const pdx = b.x - pil.x;
    const pdy = b.y - pil.y;
    const pdist = Math.hypot(pdx, pdy);
    const minR = pil.r + BOT_COLLISION_RADIUS;
    if (pdist < minR) {
      const nx = pdist > 0.01 ? pdx / pdist : 1;
      const ny = pdist > 0.01 ? pdy / pdist : 0;
      b.x = pil.x + nx * minR;
      b.y = pil.y + ny * minR;
      const vn = b.vx * nx + b.vy * ny;
      if (vn < 0) {
        const restitution = 1.45;
        b.vx -= restitution * vn * nx;
        b.vy -= restitution * vn * ny;
        b.angularVel += (b.vx * -ny + b.vy * nx) * 0.16;
      } else {
        // Calibrated for 20Hz baseline (45 px/s at dt=0.05 -> 900 px/s^2)
        b.vx += nx * 900 * dt;
        b.vy += ny * 900 * dt;
      }
    }
  }

  // Solid collision with environment breakable barriers (Cryo crystals / Sandstone ruins)
  if (envCtx?.barriers) {
    for (const bar of envCtx.barriers) {
      if (bar.hp <= 0) continue;
      const pdx = b.x - bar.x;
      const pdy = b.y - bar.y;
      const pdist = Math.hypot(pdx, pdy);
      const minR = bar.r + BOT_COLLISION_RADIUS;
      if (pdist < minR) {
        const nx = pdist > 0.01 ? pdx / pdist : 1;
        const ny = pdist > 0.01 ? pdy / pdist : 0;
        b.x = bar.x + nx * minR;
        b.y = bar.y + ny * minR;
        const vn = b.vx * nx + b.vy * ny;
        if (vn < 0) {
          const impact = Math.abs(vn);
          b.vx -= 1.35 * vn * nx;
          b.vy -= 1.35 * vn * ny;
          if (impact > 95) {
            bar.hp = Math.max(0, bar.hp - Math.round(impact * 0.095));
            if (bar.hp <= 0) brokenBarriers.push(bar);
          }
        }
      }
    }
  }

  // Solid collision with Orbital Deck moving armored cargo pods
  if (env === 'orbital_deck' && envCtx) {
    const pods = getEnvCargoPods('orbital_deck', envCtx.mode, envCtx.elapsedSec);
    for (const pod of pods) {
      const pdx = b.x - pod.x;
      const pdy = b.y - pod.y;
      const pdist = Math.hypot(pdx, pdy);
      const minR = pod.r + BOT_COLLISION_RADIUS;
      if (pdist < minR) {
        const nx = pdist > 0.01 ? pdx / pdist : 1;
        const ny = pdist > 0.01 ? pdy / pdist : 0;
        b.x = pod.x + nx * minR;
        b.y = pod.y + ny * minR;
        const rvn = (b.vx - pod.vx) * nx + (b.vy - pod.vy) * ny;
        if (rvn < 0) {
          b.vx -= 1.55 * rvn * nx;
          b.vy -= 1.55 * rvn * ny;
          b.angularVel += (b.vx * -ny + b.vy * nx) * 0.22;
        }
      }
    }
  }

  // Re-clamp inside arena wall bounds after obstacle pushouts
  clampBotToArena(b);

  for (const pad of pads) {
    if (Math.hypot(b.x - pad.x, b.y - pad.y) <= pad.r + 14) {
      if (pad.kind === 'boost') {
        b.energy = Math.min(100, b.energy + 10 * dt);
        // Calibrated for 20Hz baseline (32 px/s at dt=0.05 -> 640 px/s^2)
        b.vx += Math.cos(rad) * 640 * dt;
        b.vy += Math.sin(rad) * 640 * dt;
      } else {
        b.energy = Math.max(0, b.energy - 14 * dt);
        b.empSlowSec = Math.max(b.empSlowSec, 0.25);
      }
    }
  }

  return { wallSlamDmg, inCryoPool, brokenBarriers };
}

export interface PressurePlateTriggerOutcome {
  armedPlates: EnvPressurePlateSnapshot[];
  triggeredPlates: { plate: EnvPressurePlateSnapshot; hits: { botIndex: number; dmg: number }[] }[];
}

export function stepPressurePlates(
  plates: EnvPressurePlateSnapshot[],
  bots: KinematicBotState[],
  dt: number
): PressurePlateTriggerOutcome {
  const armedPlates: EnvPressurePlateSnapshot[] = [];
  const triggeredPlates: { plate: EnvPressurePlateSnapshot; hits: { botIndex: number; dmg: number }[] }[] = [];

  for (const pl of plates) {
    if (pl.cooldownSec > 0) pl.cooldownSec = Math.max(0, pl.cooldownSec - dt);
    if (pl.armingSec > 0) {
      pl.armingSec = Math.max(0, pl.armingSec - dt);
      if (pl.armingSec <= 0) {
        pl.cooldownSec = 4.2;
        const hits: { botIndex: number; dmg: number }[] = [];
        for (let bi = 0; bi < bots.length; bi++) {
          const tgt = bots[bi];
          if (tgt.hp <= 0) continue;
          const dist = Math.hypot(tgt.x - pl.x, tgt.y - pl.y);
          if (dist <= pl.r + 54) {
            const armorFactor = safeArmorFactor(tgt.durabilityStat, 0.0025, 0.45);
            const dmg = Math.max(1, Math.round(12 * armorFactor));
            tgt.hp = Math.max(0, tgt.hp - dmg);
            const nx = dist > 0.01 ? (tgt.x - pl.x) / dist : 1;
            const ny = dist > 0.01 ? (tgt.y - pl.y) / dist : 0;
            const massScale = Math.max(0.5, Math.min(1.4, 22 / Math.max(14, tgt.weightStat)));
            tgt.vx = nx * 290 * massScale;
            tgt.vy = ny * 290 * massScale;
            tgt.knockbackLockSec = 0.25;
            hits.push({ botIndex: bi, dmg });
          }
        }
        triggeredPlates.push({ plate: pl, hits });
      }
    } else if (pl.cooldownSec <= 0) {
      const stepped = bots.some((b) => b.hp > 0 && Math.hypot(b.x - pl.x, b.y - pl.y) <= pl.r + 16);
      if (stepped) {
        pl.armingSec = 0.65;
        armedPlates.push(pl);
      }
    }
  }
  return { armedPlates, triggeredPlates };
}

export interface BotCollisionOutcome {
  collided: boolean;
  damaged: boolean;
  relSpd: number;
  dmgToP1: number;
  dmgToP2: number;
  p1Parried: boolean;
  p2Parried: boolean;
}

export function resolveBotToBotCollision(
  p1: KinematicBotState,
  p2: KinematicBotState,
  canApplyDamage: boolean
): BotCollisionOutcome {
  const dx = p2.x - p1.x;
  const dy = p2.y - p1.y;
  const dist = Math.hypot(dx, dy);
  if (dist >= BOT_COLLISION_DIAMETER) {
    return { collided: false, damaged: false, relSpd: 0, dmgToP1: 0, dmgToP2: 0, p1Parried: false, p2Parried: false };
  }

  const nx = dist > 0.01 ? dx / dist : 1;
  const ny = dist > 0.01 ? dy / dist : 0;
  const overlap = BOT_COLLISION_DIAMETER - dist;
  const m1 = Math.max(12, p1.weightStat + (p1.ability.type === 'kinetic_brace' && p1.abilityActiveSec > 0 ? 18 : 0));
  const m2 = Math.max(12, p2.weightStat + (p2.ability.type === 'kinetic_brace' && p2.abilityActiveSec > 0 ? 18 : 0));
  const invM1 = 1 / m1;
  const invM2 = 1 / m2;
  const invSum = invM1 + invM2;
  p1.x -= nx * (overlap * (invM1 / invSum) + 2);
  p1.y -= ny * (overlap * (invM1 / invSum) + 2);
  p2.x += nx * (overlap * (invM2 / invSum) + 2);
  p2.y += ny * (overlap * (invM2 / invSum) + 2);
  clampBotToArena(p1);
  clampBotToArena(p2);

  const rvx = p2.vx - p1.vx;
  const rvy = p2.vy - p1.vy;
  const vn = rvx * nx + rvy * ny;
  const relSpd = Math.hypot(rvx, rvy);

  if (vn < 0) {
    const restitution = 0.58;
    const j = (-(1 + restitution) * vn) / invSum;
    p1.vx -= j * invM1 * nx;
    p1.vy -= j * invM1 * ny;
    p2.vx += j * invM2 * nx;
    p2.vy += j * invM2 * ny;
    const vt = rvx * -ny + rvy * nx;
    p1.angularVel += Math.max(-180, Math.min(180, vt * 0.42));
    p2.angularVel -= Math.max(-180, Math.min(180, vt * 0.42));
  }

  if (!canApplyDamage || relSpd <= 38) {
    return { collided: true, damaged: false, relSpd, dmgToP1: 0, dmgToP2: 0, p1Parried: false, p2Parried: false };
  }

  const speedMult = Math.min(2.0, Math.max(0.7, relSpd / 160));
  const p1Dot = Math.cos((p1.angle * Math.PI) / 180) * nx + Math.sin((p1.angle * Math.PI) / 180) * ny;
  const p2Dot = Math.cos((p2.angle * Math.PI) / 180) * -nx + Math.sin((p2.angle * Math.PI) / 180) * -ny;

  let dmgToP2 = (9 + Math.max(0, p1Dot) * 5 + (m1 - m2) * 0.14) * speedMult * safeArmorFactor(p2.durabilityStat, 0.0045, 0.45);
  let dmgToP1 = (9 + Math.max(0, p2Dot) * 5 + (m2 - m1) * 0.14) * speedMult * safeArmorFactor(p1.durabilityStat, 0.0045, 0.45);

  if (p1.hasFrontArmor && p1Dot > 0.35) dmgToP1 *= 0.72;
  if (p2.hasFrontArmor && p2Dot > 0.35) dmgToP2 *= 0.72;

  const p1ParryActive = p1.ability.type === 'kinetic_brace' && p1.parryWindowSec > 0;
  const p2ParryActive = p2.ability.type === 'kinetic_brace' && p2.parryWindowSec > 0;
  let p1Parried = false;
  let p2Parried = false;

  if (p1.ability.type === 'kinetic_brace' && p1.abilityActiveSec > 0) {
    p1Parried = p1ParryActive;
    dmgToP1 *= p1Parried ? 0 : 0.45;
    dmgToP2 *= p1Parried ? 1.55 : 1.25;
  }
  if (p2.ability.type === 'kinetic_brace' && p2.abilityActiveSec > 0) {
    p2Parried = p2ParryActive;
    dmgToP2 *= p2Parried ? 0 : 0.45;
    dmgToP1 *= p2Parried ? 1.55 : 1.25;
  }

  dmgToP1 = p1ParryActive ? 0 : Math.max(2, dmgToP1);
  dmgToP2 = p2ParryActive ? 0 : Math.max(2, dmgToP2);
  p1.hp = Math.max(0, p1.hp - dmgToP1);
  p2.hp = Math.max(0, p2.hp - dmgToP2);
  p1.knockbackLockSec = 0.2;
  p2.knockbackLockSec = 0.2;

  return { collided: true, damaged: true, relSpd, dmgToP1, dmgToP2, p1Parried, p2Parried };
}
