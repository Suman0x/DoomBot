import { ArenaEnvironmentId, ArenaLayoutPreset, BattleMode } from '../types';

export const ARENA_WIDTH = 1350;
export const ARENA_HEIGHT = 780;
export const ARENA_CENTER_X = ARENA_WIDTH / 2; // 675
export const ARENA_CENTER_Y = ARENA_HEIGHT / 2; // 390
export const ARENA_WALL_MARGIN = 26;
export const BOT_COLLISION_RADIUS = 27;
export const BOT_COLLISION_DIAMETER = BOT_COLLISION_RADIUS * 2; // 54

export const ARENA_TIME_LIMIT_SEC = 45;
export const ARENA_SUDDEN_DEATH_SEC = 12;

export const SUMO_INITIAL_RADIUS = 322;
export const SUMO_MIN_RADIUS = 210;
export const SUMO_SHRINK_PER_SEC = 9.3;

export const KING_ZONE_RADIUS = 135;

export const CTF_LEFT_BASE_X = 120;
export const CTF_RIGHT_BASE_X = 1230;
export const CTF_CAPTURE_X_MIN = 175;
export const CTF_CAPTURE_X_MAX = 1175;

export const LAST_STANDING_SD_SHRINK_PER_SEC = 15;

export const SPAWN_P1 = { x: 270, y: ARENA_CENTER_Y, angle: 0 };
export const SPAWN_P2 = { x: 1080, y: ARENA_CENTER_Y, angle: 180 };

export function getSpawnsForMode(mode: BattleMode): {
  p1: { x: number; y: number; angle: number };
  p2: { x: number; y: number; angle: number };
} {
  if (mode === 'sumo') {
    return {
      p1: { x: ARENA_CENTER_X - 150, y: ARENA_CENTER_Y, angle: 0 },
      p2: { x: ARENA_CENTER_X + 150, y: ARENA_CENTER_Y, angle: 180 },
    };
  }
  return {
    p1: { ...SPAWN_P1 },
    p2: { ...SPAWN_P2 },
  };
}

export const CRATE_SPAWN_BOUNDS = {
  minX: 340,
  width: 670,
  minY: 165,
  height: 450,
};

export interface ArenaPillarSpec {
  x: number;
  y: number;
  r: number;
}

export interface ArenaPadSpec {
  x: number;
  y: number;
  r: number;
  kind: 'boost' | 'emp';
}

export interface ArenaHazardCircleSpec {
  x: number;
  y: number;
  r: number;
}

export interface ArenaPulverizerSpec extends ArenaHazardCircleSpec {
  sideZ: -1 | 1;
}

export interface ArenaLayoutGeometry {
  pillars: ArenaPillarSpec[];
  pads: ArenaPadSpec[];
  saws: ArenaHazardCircleSpec[];
  flippers: ArenaHazardCircleSpec[];
  pulverizers: ArenaPulverizerSpec[];
}

export const ARENA_LAYOUT_PRESETS: { id: ArenaLayoutPreset; label: string; desc: string }[] = [
  { id: 'standard', label: 'Standard Pit', desc: 'Balanced cover pillars, saws, and corner crushers' },
  { id: 'open_pit', label: 'Open Duel', desc: 'Zero interior pillars for unobstructed long-range combat' },
  { id: 'hazard_cross', label: 'Hazard Cross', desc: '4-pillar bunker grid with mid-lane traps' },
];

export function getPillarsForMode(mode: BattleMode, layout: ArenaLayoutPreset = 'standard'): ArenaPillarSpec[] {
  if (mode === 'sumo' || layout === 'open_pit') return [];
  if (layout === 'hazard_cross') {
    return [
      { x: 460, y: 220, r: 26 },
      { x: 890, y: 220, r: 26 },
      { x: 460, y: 560, r: 26 },
      { x: 890, y: 560, r: 26 },
    ];
  }
  if (mode === 'king_of_arena') {
    return [
      { x: 375, y: 232, r: 28 },
      { x: 975, y: 548, r: 28 },
    ];
  }
  if (mode === 'capture_flag') {
    return [
      { x: 472, y: 232, r: 26 },
      { x: 878, y: 548, r: 26 },
    ];
  }
  return [
    { x: 450, y: 232, r: 28 },
    { x: 900, y: 548, r: 28 },
  ];
}

export function getPadsForMode(mode: BattleMode, layout: ArenaLayoutPreset = 'standard'): ArenaPadSpec[] {
  if (mode === 'sumo') {
    return [{ x: ARENA_CENTER_X, y: ARENA_CENTER_Y, r: 32, kind: 'boost' }];
  }
  if (layout === 'open_pit') {
    return [
      { x: ARENA_CENTER_X, y: 195, r: 30, kind: 'boost' },
      { x: ARENA_CENTER_X, y: 585, r: 30, kind: 'boost' },
    ];
  }
  if (mode === 'king_of_arena') {
    return [
      { x: ARENA_CENTER_X, y: 155, r: 30, kind: 'emp' },
      { x: ARENA_CENTER_X, y: 625, r: 30, kind: 'emp' },
    ];
  }
  if (mode === 'capture_flag') {
    return [
      { x: ARENA_CENTER_X, y: 165, r: 30, kind: 'boost' },
      { x: ARENA_CENTER_X, y: 615, r: 30, kind: 'boost' },
    ];
  }
  return [
    { x: ARENA_CENTER_X, y: 175, r: 30, kind: 'boost' },
    { x: ARENA_CENTER_X, y: 605, r: 30, kind: 'boost' },
    { x: ARENA_CENTER_X, y: ARENA_CENTER_Y, r: 28, kind: 'emp' },
  ];
}

export function getArenaLayoutGeometry(mode: BattleMode, layout: ArenaLayoutPreset = 'standard'): ArenaLayoutGeometry {
  const pillars = getPillarsForMode(mode, layout);
  const pads = getPadsForMode(mode, layout);
  if (mode === 'sumo') {
    return { pillars, pads, saws: [], flippers: [], pulverizers: [] };
  }

  const saws: ArenaHazardCircleSpec[] = [
    { x: 248, y: 138, r: 24 },
    { x: 1102, y: 138, r: 24 },
    { x: 248, y: 642, r: 24 },
    { x: 1102, y: 642, r: 24 },
  ];

  if (layout === 'hazard_cross') {
    saws.push({ x: 675, y: 235, r: 24 }, { x: 675, y: 545, r: 24 });
  }

  const flippers: ArenaHazardCircleSpec[] = [
    { x: ARENA_CENTER_X, y: 86, r: 26 },
    { x: ARENA_CENTER_X, y: ARENA_HEIGHT - 86, r: 26 },
  ];

  const pulverizers: ArenaPulverizerSpec[] = [
    { x: 375, y: 102, r: 34, sideZ: -1 },
    { x: 975, y: 678, r: 34, sideZ: 1 },
  ];

  return { pillars, pads, saws, flippers, pulverizers };
}

export const ARENA_ENVIRONMENTS: {
  id: ArenaEnvironmentId;
  label: string;
  shortLabel: string;
  tagline: string;
}[] = [
  {
    id: 'battlebox',
    label: 'BattleBox',
    shortLabel: 'BattleBox',
    tagline: 'Bolted titanium stadium • balanced traction & hydraulic crushers',
  },
  {
    id: 'cryo_vault',
    label: 'Cryo Vault',
    shortLabel: 'Cryo Vault',
    tagline: 'Low-friction coolant pools • shatterable ice barriers & cryo vents',
  },
  {
    id: 'orbital_deck',
    label: 'Orbital Deck',
    shortLabel: 'Orbital',
    tagline: 'Orbiting cargo containers • magnetic tether pylons & low-drag drift',
  },
  {
    id: 'overgrown_ruin',
    label: 'Jungle Ruin',
    shortLabel: 'Jungle Ruin',
    tagline: 'Sandstone pressure-plate shock traps • crumbling vine-covered blocks',
  },
  {
    id: 'obsidian_core',
    label: 'Obsidian Core',
    shortLabel: 'Obsidian Core',
    tagline: 'Omega Overlord’s monolithic void citadel • violet plasma beam & gold halo rings',
  },
];

export function normalizeArenaEnvironment(value?: string | null): ArenaEnvironmentId {
  if (
    value === 'cryo_vault' ||
    value === 'orbital_deck' ||
    value === 'overgrown_ruin' ||
    value === 'obsidian_core' ||
    value === 'battlebox'
  ) {
    return value;
  }
  return 'battlebox';
}

export interface ArenaIcePoolSpec {
  id: string;
  x: number;
  y: number;
  r: number;
}

export interface ArenaCargoPodSpec {
  id: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  angle: number;
}

export interface ArenaMagnetPylonSpec {
  id: string;
  x: number;
  y: number;
  pullRadius: number;
  coreRadius: number;
  polarity: 1 | -1;
}

export interface ArenaPressurePlateSpec {
  id: string;
  x: number;
  y: number;
  r: number;
}

export interface ArenaBreakableSpec {
  id: string;
  x: number;
  y: number;
  r: number;
  maxHp: number;
  kind: 'cryo_crystal' | 'sandstone_ruin';
}

export function getEnvIcePools(env: ArenaEnvironmentId, mode: BattleMode): ArenaIcePoolSpec[] {
  if (env !== 'cryo_vault') return [];
  if (mode === 'sumo') {
    return [{ id: 'ice_center', x: ARENA_CENTER_X, y: ARENA_CENTER_Y, r: 120 }];
  }
  return [
    { id: 'ice_nw', x: 430, y: 245, r: 108 },
    { id: 'ice_se', x: 920, y: 535, r: 108 },
  ];
}

export function getEnvBreakableBarriers(
  env: ArenaEnvironmentId,
  mode: BattleMode,
  layout: ArenaLayoutPreset
): ArenaBreakableSpec[] {
  if (mode === 'sumo' || layout === 'open_pit') return [];
  if (env === 'cryo_vault') {
    return [
      { id: 'cryo_bar_1', x: 455, y: 525, r: 30, maxHp: 38, kind: 'cryo_crystal' },
      { id: 'cryo_bar_2', x: 895, y: 255, r: 30, maxHp: 38, kind: 'cryo_crystal' },
    ];
  }
  if (env === 'overgrown_ruin') {
    return [
      { id: 'ruin_bar_1', x: 520, y: 215, r: 30, maxHp: 44, kind: 'sandstone_ruin' },
      { id: 'ruin_bar_2', x: 830, y: 565, r: 30, maxHp: 44, kind: 'sandstone_ruin' },
    ];
  }
  return [];
}

export function getEnvCargoPods(env: ArenaEnvironmentId, mode: BattleMode, elapsedSec: number): ArenaCargoPodSpec[] {
  if (env !== 'orbital_deck' || mode === 'sumo') return [];
  const orbitRx = 265;
  const orbitRy = 185;
  const omega = 0.52;
  const pods: ArenaCargoPodSpec[] = [];
  for (let i = 0; i < 2; i++) {
    const theta = elapsedSec * omega + i * Math.PI;
    const x = ARENA_CENTER_X + Math.cos(theta) * orbitRx;
    const y = ARENA_CENTER_Y + Math.sin(theta) * orbitRy;
    const vx = -Math.sin(theta) * orbitRx * omega;
    const vy = Math.cos(theta) * orbitRy * omega;
    pods.push({
      id: `pod_${i}`,
      x,
      y,
      vx,
      vy,
      r: 30,
      angle: (Math.atan2(vy, vx) * 180) / Math.PI,
    });
  }
  return pods;
}

export function getEnvMagnetPylons(
  env: ArenaEnvironmentId,
  mode: BattleMode,
  layout: ArenaLayoutPreset
): ArenaMagnetPylonSpec[] {
  if (env !== 'orbital_deck') return [];
  if (mode === 'sumo' || layout === 'open_pit') {
    return [{ id: 'mag_center', x: ARENA_CENTER_X, y: ARENA_CENTER_Y, pullRadius: 155, coreRadius: 24, polarity: 1 }];
  }
  return [
    { id: 'mag_n', x: ARENA_CENTER_X, y: 185, pullRadius: 135, coreRadius: 22, polarity: 1 },
    { id: 'mag_s', x: ARENA_CENTER_X, y: ARENA_HEIGHT - 185, pullRadius: 135, coreRadius: 22, polarity: -1 },
  ];
}

export function getEnvPressurePlates(env: ArenaEnvironmentId, mode: BattleMode): ArenaPressurePlateSpec[] {
  if (env !== 'overgrown_ruin' || mode === 'sumo') return [];
  if (mode === 'king_of_arena') {
    return [
      { id: 'plate_w', x: 390, y: 515, r: 34 },
      { id: 'plate_e', x: 960, y: 265, r: 34 },
    ];
  }
  return [
    { id: 'plate_c', x: ARENA_CENTER_X, y: ARENA_CENTER_Y, r: 36 },
    { id: 'plate_w', x: 390, y: 515, r: 32 },
    { id: 'plate_e', x: 960, y: 265, r: 32 },
  ];
}
