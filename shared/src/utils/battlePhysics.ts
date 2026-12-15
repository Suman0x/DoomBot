import {
  ARENA_HEIGHT,
  ARENA_WALL_MARGIN,
  ARENA_WIDTH,
  ArenaPadSpec,
  ArenaPillarSpec,
  BOT_COLLISION_DIAMETER,
} from '../constants/arena';
import { AbilitySpec } from './battleHelpers';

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
  if (Math.abs(diff) <= maxStepDeg) return targetDeg;
  return currentDeg + Math.sign(diff) * maxStepDeg;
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

export function integrateBotKinematics(
  b: KinematicBotState,
  input: { throttle: number; strafe: number; speedCapPct: number },
  dt: number,
  pillars: ArenaPillarSpec[],
  pads: ArenaPadSpec[]
): { wallSlamDmg: number } {
  const { throttle, strafe, speedCapPct } = input;

  if (b.energy <= 0.5) b.brownout = true;
  else if (b.energy > 18) b.brownout = false;

  const drainScale = 160 / Math.max(100, b.maxEnergy);
  if (Math.abs(throttle) > 0.05 || Math.abs(strafe) > 0.05) {
    b.energy = Math.max(0, b.energy - (Math.abs(throttle) + Math.abs(strafe) * 0.6) * 2.0 * drainScale * dt);
  } else {
    b.energy = Math.min(100, b.energy + 4.0 * dt);
  }

  let mult = speedCapPct / 100;
  if (b.brownout) mult *= 0.45;
  if (b.empSlowSec > 0) mult *= 0.48;
  if (b.boosting) mult *= 1.42;
  if (b.ability.type === 'overdrive_dash' && b.abilityActiveSec > 0) mult *= 1.55;

  if (Math.abs(b.angularVel) > 0.5) {
    b.angle += b.angularVel * dt;
    b.angularVel *= Math.exp(-8.5 * dt);
  } else {
    b.angularVel = 0;
  }

  const rad = (b.angle * Math.PI) / 180;
  const fwdX = Math.cos(rad);
  const fwdY = Math.sin(rad);
  const perpX = -fwdY;
  const perpY = fwdX;
  const maxSpd = (138 + b.speedStat * 2.15) * mult;

  if (b.knockbackLockSec <= 0) {
    const desiredFwd = throttle * maxSpd;
    const desiredLat = strafe * maxSpd;
    const curFwd = b.vx * fwdX + b.vy * fwdY;
    const curLat = b.vx * perpX + b.vy * perpY;
    const fwdGrip = Math.min(1, (5.8 + b.accelStat * 0.09) * dt);
    const latGrip = Math.min(1, (4.2 + b.stabilityStat * 0.11) * dt);
    const nextFwd = curFwd + (desiredFwd - curFwd) * fwdGrip;
    const nextLat = curLat + (desiredLat - curLat) * latGrip;
    b.vx = fwdX * nextFwd + perpX * nextLat;
    b.vy = fwdY * nextFwd + perpY * nextLat;
  } else {
    b.vx *= Math.pow(0.92, dt * 60);
    b.vy *= Math.pow(0.92, dt * 60);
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
  if ((b.knockbackLockSec > 0 || wallImpactSpeed > 185) && b.wallSlamCooldownSec <= 0) {
    const slamEdge = minBound + 8;
    if (b.x <= slamEdge || b.x >= ARENA_WIDTH - slamEdge || b.y <= slamEdge || b.y >= ARENA_HEIGHT - slamEdge) {
      b.wallSlamCooldownSec = 0.7;
      wallSlamDmg = Math.max(5, Math.min(14, Math.round(5 + wallImpactSpeed * 0.025)));
      b.hp = Math.max(0, b.hp - wallSlamDmg);
    }
  }

  for (const pil of pillars) {
    const pdx = b.x - pil.x;
    const pdy = b.y - pil.y;
    const pdist = Math.hypot(pdx, pdy);
    const minR = pil.r + 22;
    if (pdist < minR && pdist > 0.01) {
      const nx = pdx / pdist;
      const ny = pdy / pdist;
      b.x = pil.x + nx * minR;
      b.y = pil.y + ny * minR;
      const vn = b.vx * nx + b.vy * ny;
      if (vn < 0) {
        const restitution = 1.45;
        b.vx -= restitution * vn * nx;
        b.vy -= restitution * vn * ny;
        b.angularVel += (b.vx * -ny + b.vy * nx) * 0.16;
      } else {
        b.vx += nx * 45;
        b.vy += ny * 45;
      }
    }
  }

  for (const pad of pads) {
    if (Math.hypot(b.x - pad.x, b.y - pad.y) <= pad.r + 14) {
      if (pad.kind === 'boost') {
        b.energy = Math.min(100, b.energy + 10 * dt);
        b.vx += Math.cos(rad) * 32;
        b.vy += Math.sin(rad) * 32;
      } else {
        b.energy = Math.max(0, b.energy - 14 * dt);
        b.empSlowSec = Math.max(b.empSlowSec, 0.25);
      }
    }
  }

  return { wallSlamDmg };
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
  if (dist >= BOT_COLLISION_DIAMETER || dist <= 0.01) {
    return { collided: false, damaged: false, relSpd: 0, dmgToP1: 0, dmgToP2: 0, p1Parried: false, p2Parried: false };
  }

  const nx = dx / dist;
  const ny = dy / dist;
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

  let dmgToP2 = (9 + Math.max(0, p1Dot) * 5 + (m1 - m2) * 0.14) * speedMult * (1 - p2.durabilityStat * 0.0045);
  let dmgToP1 = (9 + Math.max(0, p2Dot) * 5 + (m2 - m1) * 0.14) * speedMult * (1 - p1.durabilityStat * 0.0045);

  if (p1.hasFrontArmor && p1Dot > 0.35) dmgToP1 *= 0.72;
  if (p2.hasFrontArmor && p2Dot > 0.35) dmgToP2 *= 0.72;

  let p1Parried = false;
  let p2Parried = false;

  if (p1.ability.type === 'kinetic_brace' && p1.abilityActiveSec > 0) {
    p1Parried = p1.parryWindowSec > 0;
    dmgToP1 *= p1Parried ? 0 : 0.45;
    dmgToP2 *= p1Parried ? 1.55 : 1.25;
  }
  if (p2.ability.type === 'kinetic_brace' && p2.abilityActiveSec > 0) {
    p2Parried = p2.parryWindowSec > 0;
    dmgToP2 *= p2Parried ? 0 : 0.45;
    dmgToP1 *= p2Parried ? 1.55 : 1.25;
  }

  dmgToP1 = p1.parryWindowSec > 0 ? 0 : Math.max(2, dmgToP1);
  dmgToP2 = p2.parryWindowSec > 0 ? 0 : Math.max(2, dmgToP2);
  p1.hp = Math.max(0, p1.hp - dmgToP1);
  p2.hp = Math.max(0, p2.hp - dmgToP2);
  p1.knockbackLockSec = 0.2;
  p2.knockbackLockSec = 0.2;

  return { collided: true, damaged: true, relSpd, dmgToP1, dmgToP2, p1Parried, p2Parried };
}
