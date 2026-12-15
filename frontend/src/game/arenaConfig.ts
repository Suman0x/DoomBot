import * as THREE from 'three';
import { ARENA_CENTER_X, ARENA_CENTER_Y } from '@doombot/shared';

export type ArenaCameraMode = 'pit' | 'chase' | 'top';
export type ArenaTheme = 'battlebox' | 'cyber' | 'scrapyard';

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
    fogDensity: 0.009,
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
  cyber: {
    bg: 0x04040f,
    fogDensity: 0.01,
    hemiSky: 0x67e8f9,
    hemiGround: 0x090518,
    keyColor: 0xe0f2fe,
    leftSpot: 0x22d3ee,
    rightSpot: 0xe879f9,
    floorTint: 0xcfe8ff,
    outerFloor: 0x070818,
    wallColor: 0x131936,
    trussColor: 0x1b2142,
    trimHex: 0x22d3ee,
    trimCss: '#22d3ee',
    ringHex: 0xe879f9,
    beamHex: 0x67e8f9,
  },
  scrapyard: {
    bg: 0x0c0806,
    fogDensity: 0.0105,
    hemiSky: 0xfde68a,
    hemiGround: 0x140d08,
    keyColor: 0xffedd5,
    leftSpot: 0xf59e0b,
    rightSpot: 0xef4444,
    floorTint: 0xebd8c5,
    outerFloor: 0x120d0a,
    wallColor: 0x29201b,
    trussColor: 0x332721,
    trimHex: 0xf97316,
    trimCss: '#f97316',
    ringHex: 0xfbbf24,
    beamHex: 0xfef3c7,
  },
};
