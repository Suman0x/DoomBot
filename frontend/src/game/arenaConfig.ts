import * as THREE from 'three';
import { ARENA_CENTER_X, ARENA_CENTER_Y, ArenaEnvironmentId } from '@doombot/shared';

export type ArenaCameraMode = 'pit' | 'chase' | 'top';
export type ArenaTheme = ArenaEnvironmentId;

export const ARENA_SCALE = 0.025; // maps 1350x780 into 33.75 x 19.5 world units

export function toWorldX(ax: number): number {
  return (ax - ARENA_CENTER_X) * ARENA_SCALE;
}

export function toWorldZ(ay: number): number {
  return (ay - ARENA_CENTER_Y) * ARENA_SCALE;
}

export function toArenaX(wx: number): number {
  return wx / ARENA_SCALE + ARENA_CENTER_X;
}

export function toArenaY(wz: number): number {
  return wz / ARENA_SCALE + ARENA_CENTER_Y;
}

export function arenaAngleToThreeY(angleDeg: number): number {
  return -(angleDeg * Math.PI) / 180 - Math.PI / 2;
}

export function lerpAngleDeg(fromDeg: number, toDeg: number, t: number): number {
  let diff = (toDeg - fromDeg) % 360;
  if (diff > 180) diff -= 360;
  if (diff < -180) diff += 360;
  return fromDeg + diff * t;
}

export function disposeObject(obj: THREE.Object3D): void {
  obj.traverse((child) => {
    const m = child as THREE.Mesh;
    if (m.geometry) m.geometry.dispose();
    if (m.material) {
      if (Array.isArray(m.material)) m.material.forEach((mm) => mm.dispose());
      else m.material.dispose();
    }
  });
}

export interface ArenaThemePalette {
  bg: number;
  fogDensity: number;
  hemiSky: number;
  hemiGround: number;
  keyColor: number;
  leftSpot: number;
  rightSpot: number;
  floorTint: number;
  outerFloor: number;
  wallColor: number;
  trussColor: number;
  trimHex: number;
  trimCss: string;
  ringHex: number;
  beamHex: number;
}

export const ARENA_THEME_PALETTES: Record<ArenaTheme, ArenaThemePalette> = {
  battlebox: {
    bg: 0x08080a,
    fogDensity: 0.0085,
    hemiSky: 0x8fafff,
    hemiGround: 0x101013,
    keyColor: 0xfff7ed,
    leftSpot: 0x648cff,
    rightSpot: 0xed6a60,
    floorTint: 0xffffff,
    outerFloor: 0x0c0c0f,
    wallColor: 0x15151a,
    trussColor: 0x1e1e24,
    trimHex: 0x648cff,
    trimCss: '#648cff',
    ringHex: 0x6ce99e,
    beamHex: 0xffffff,
  },
  cryo_vault: {
    bg: 0x07131f,
    fogDensity: 0.011,
    hemiSky: 0xbae6fd,
    hemiGround: 0x091928,
    keyColor: 0xe0f2fe,
    leftSpot: 0x38bdf8,
    rightSpot: 0x7dd3fc,
    floorTint: 0xdbeafe,
    outerFloor: 0x091522,
    wallColor: 0x12263a,
    trussColor: 0x1b344d,
    trimHex: 0x38bdf8,
    trimCss: '#38bdf8',
    ringHex: 0x7dd3fc,
    beamHex: 0xe0f2fe,
  },
  orbital_deck: {
    bg: 0x060d1c,
    fogDensity: 0.0022,
    hemiSky: 0x93c5fd,
    hemiGround: 0x0c1628,
    keyColor: 0xfff8e7,
    leftSpot: 0x60a5fa,
    rightSpot: 0xf59e0b,
    floorTint: 0xe2e8f0,
    outerFloor: 0x0c1322,
    wallColor: 0x1e293b,
    trussColor: 0x263147,
    trimHex: 0x60a5fa,
    trimCss: '#60a5fa',
    ringHex: 0x38bdf8,
    beamHex: 0xfef3c7,
  },
  overgrown_ruin: {
    bg: 0x101911,
    fogDensity: 0.0105,
    hemiSky: 0x86efac,
    hemiGround: 0x281e12,
    keyColor: 0xffdfa8,
    leftSpot: 0xf59e0b,
    rightSpot: 0x4ade80,
    floorTint: 0xf3ead8,
    outerFloor: 0x1a2416,
    wallColor: 0x4a3d2d,
    trussColor: 0x3f3325,
    trimHex: 0x4ade80,
    trimCss: '#4ade80',
    ringHex: 0xfbbf24,
    beamHex: 0xfde68a,
  },
  obsidian_core: {
    bg: 0x07040c,
    fogDensity: 0.0082,
    hemiSky: 0xc084fc,
    hemiGround: 0x12091c,
    keyColor: 0xf5d0fe,
    leftSpot: 0xa855f7,
    rightSpot: 0xfbbf24,
    floorTint: 0xd8d2e8,
    outerFloor: 0x0b0712,
    wallColor: 0x16111e,
    trussColor: 0x221930,
    trimHex: 0xc084fc,
    trimCss: '#c084fc',
    ringHex: 0xfbbf24,
    beamHex: 0xa855f7,
  },
};
