import { BattleAbilityType, BattleWeaponType, PlacedComponent } from '../types';

export interface AbilitySpec {
  type: BattleAbilityType;
  label: string;
  shortDesc: string;
  cooldownSec: number;
  durationSec: number;
  energyCost: number;
}

export interface WeaponSpec {
  type: BattleWeaponType;
  label: string;
  shortDesc: string;
  cooldownSec: number;
  energyCost: number;
  rangePx: number;
  baseDamage: number;
  knockbackMult: number;
  color: string;
  armorPiercePct?: number;
  shieldBreakMult?: number;
  recoilSpeed?: number;
  optimalRangeMinPx?: number;
  optimalRangeMaxPx?: number;
}

export const BATTLE_ABILITY_SPECS: Record<BattleAbilityType, AbilitySpec> = {
  overdrive_dash: {
    type: 'overdrive_dash',
    label: 'Overdrive Dash',
    shortDesc: 'Burst velocity surge for ramming or evading',
    cooldownSec: 5.5,
    durationSec: 0.45,
    energyCost: 14,
  },
  emp_pulse: {
    type: 'emp_pulse',
    label: 'EMP Pulse',
    shortDesc: 'Disrupts nearby rival speed & drains 18% energy',
    cooldownSec: 7.5,
    durationSec: 1.6,
    energyCost: 18,
  },
  kinetic_brace: {
    type: 'kinetic_brace',
    label: 'Kinetic Brace',
    shortDesc: 'Halves incoming damage, adds parry window & boosts knockback',
    cooldownSec: 6.5,
    durationSec: 2.2,
    energyCost: 12,
  },
};

export const BATTLE_WEAPON_SPECS: Record<BattleWeaponType, WeaponSpec> = {
  kinetic_spinner: {
    type: 'kinetic_spinner',
    label: 'Kinetic Disc',
    shortDesc: 'Continuous shredder + fast front lunge blade hit',
    cooldownSec: 1.25,
    energyCost: 7,
    rangePx: 96,
    baseDamage: 12,
    knockbackMult: 1.05,
    color: '#FBBF24',
    optimalRangeMinPx: 48,
    optimalRangeMaxPx: 92,
  },
  piston_ram: {
    type: 'piston_ram',
    label: 'Piston Ram',
    shortDesc: 'High-torque battering slam with 1.65x knockback + stun',
    cooldownSec: 1.8,
    energyCost: 9,
    rangePx: 102,
    baseDamage: 15,
    knockbackMult: 1.65,
    color: '#94A3B8',
    optimalRangeMinPx: 48,
    optimalRangeMaxPx: 98,
  },
  plasma_laser: {
    type: 'plasma_laser',
    label: 'Plasma Laser',
    shortDesc: 'Twin shield-breaking energy bolts across the arena',
    cooldownSec: 1.15,
    energyCost: 8,
    rangePx: 760,
    baseDamage: 11,
    knockbackMult: 0.55,
    color: '#38BDF8',
    shieldBreakMult: 1.35,
    optimalRangeMinPx: 240,
    optimalRangeMaxPx: 420,
  },
  flame_sweep: {
    type: 'flame_sweep',
    label: 'Flame Sweep',
    shortDesc: 'Wide thermal cone + 3.5s Burn DoT & energy heat drain',
    cooldownSec: 1.85,
    energyCost: 10,
    rangePx: 185,
    baseDamage: 9,
    knockbackMult: 0.75,
    color: '#F97316',
    optimalRangeMinPx: 95,
    optimalRangeMaxPx: 175,
  },
  railgun_slug: {
    type: 'railgun_slug',
    label: 'Hyper Railgun',
    shortDesc: 'Supersonic 65% armor-piercing slug with recoil & high push',
    cooldownSec: 2.35,
    energyCost: 13,
    rangePx: 880,
    baseDamage: 18,
    knockbackMult: 1.35,
    color: '#E879F9',
    armorPiercePct: 0.65,
    shieldBreakMult: 1.35,
    recoilSpeed: 115,
    optimalRangeMinPx: 320,
    optimalRangeMaxPx: 540,
  },
  missile_salvo: {
    type: 'missile_salvo',
    label: 'Missile Salvo',
    shortDesc: 'Twin homing spread rockets with explosive splash',
    cooldownSec: 2.0,
    energyCost: 11,
    rangePx: 720,
    baseDamage: 7,
    knockbackMult: 0.9,
    color: '#FB7185',
    recoilSpeed: 45,
    optimalRangeMinPx: 280,
    optimalRangeMaxPx: 480,
  },
  seismic_hammer: {
    type: 'seismic_hammer',
    label: 'Seismic Hammer',
    shortDesc: 'Crushing 360° shockwave smash launching nearby bots',
    cooldownSec: 2.4,
    energyCost: 12,
    rangePx: 135,
    baseDamage: 20,
    knockbackMult: 1.5,
    color: '#F59E0B',
    optimalRangeMinPx: 60,
    optimalRangeMaxPx: 125,
  },
  arc_emitter: {
    type: 'arc_emitter',
    label: 'Tesla Arc',
    shortDesc: 'Wide lightning cone draining energy & halting boost',
    cooldownSec: 1.75,
    energyCost: 11,
    rangePx: 270,
    baseDamage: 12,
    knockbackMult: 0.65,
    color: '#22D3EE',
    shieldBreakMult: 1.25,
    optimalRangeMinPx: 140,
    optimalRangeMaxPx: 245,
  },
};

export function resolveRobotAbility(
  chassisType: string | undefined,
  components: PlacedComponent[] | undefined
): AbilitySpec {
  const ids = new Set((components || []).map((c) => c.componentId));
  // Explicit EMP Coil takes priority so armor/heavy chassis doesn't silently override it
  if (ids.has('add_emp_coil')) {
    return BATTLE_ABILITY_SPECS.emp_pulse;
  }
  if (
    ids.has('add_armor_plate') ||
    ids.has('add_plasma_shield') ||
    ids.has('add_hydraulic_ram') ||
    chassisType === 'body_heavy' ||
    chassisType === 'body_juggernaut'
  ) {
    return BATTLE_ABILITY_SPECS.kinetic_brace;
  }
  if (
    ids.has('sensor_camera') ||
    ids.has('sensor_ultrasonic') ||
    ids.has('sensor_radar_dish') ||
    ids.has('sensor_laser_range')
  ) {
    return BATTLE_ABILITY_SPECS.emp_pulse;
  }
  return BATTLE_ABILITY_SPECS.overdrive_dash;
}

const EXPLICIT_COMPONENT_WEAPONS: Record<string, BattleWeaponType> = {
  weapon_railgun: 'railgun_slug',
  weapon_missile_pod: 'missile_salvo',
  weapon_pneumatic_hammer: 'seismic_hammer',
  weapon_arc_taser: 'arc_emitter',
  weapon_plasma_cannon: 'plasma_laser',
  weapon_flamethrower: 'flame_sweep',
  weapon_piston_ram: 'piston_ram',
  weapon_saw_blade: 'kinetic_spinner',
};

export function resolveRobotLoadout(
  chassisType: string | undefined,
  components: PlacedComponent[] | undefined
): { primary: WeaponSpec; secondary: WeaponSpec | null } {
  const comps = components || [];
  const explicitOrdered: BattleWeaponType[] = [];

  for (let i = comps.length - 1; i >= 0; i--) {
    const w = EXPLICIT_COMPONENT_WEAPONS[comps[i].componentId];
    if (w && !explicitOrdered.includes(w)) {
      explicitOrdered.push(w);
    }
  }

  for (let i = comps.length - 1; i >= 0; i--) {
    const id = comps[i].componentId;
    let legacy: BattleWeaponType | null = null;
    if (id === 'add_hydraulic_ram' || id === 'add_armor_plate') legacy = 'piston_ram';
    else if (id === 'add_emp_coil' || id === 'sensor_laser_range' || id === 'sensor_radar_dish') legacy = 'plasma_laser';
    else if (id === 'add_nitro_thruster' || id === 'move_hover_thruster') legacy = 'flame_sweep';
    if (legacy && !explicitOrdered.includes(legacy)) {
      explicitOrdered.push(legacy);
    }
  }

  if (explicitOrdered.length === 0) {
    explicitOrdered.push(chassisType === 'body_juggernaut' ? 'piston_ram' : 'kinetic_spinner');
  }

  return {
    primary: BATTLE_WEAPON_SPECS[explicitOrdered[0]],
    secondary: explicitOrdered.length > 1 ? BATTLE_WEAPON_SPECS[explicitOrdered[1]] : null,
  };
}

export function resolveRobotWeapon(
  chassisType: string | undefined,
  components: PlacedComponent[] | undefined
): WeaponSpec {
  return resolveRobotLoadout(chassisType, components).primary;
}
