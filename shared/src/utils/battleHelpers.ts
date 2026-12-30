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
  hydraulic_flipper: {
    type: 'hydraulic_flipper',
    label: 'Hydraulic Flipper',
    shortDesc: 'Launches nearby rivals skyward in a spinning flip & upside-down stun',
    cooldownSec: 7.0,
    durationSec: 0.55,
    energyCost: 16,
  },
  napalm_surge: {
    type: 'napalm_surge',
    label: 'Napalm Surge',
    shortDesc: 'Hurls molten fire pools that burn foes & detonate already-burning targets',
    cooldownSec: 7.5,
    durationSec: 4.0,
    energyCost: 18,
  },
  gravity_slam: {
    type: 'gravity_slam',
    label: 'Meteor Slam',
    shortDesc: 'Leaps skyward toward your rival and slams down with an AoE shockwave',
    cooldownSec: 8.0,
    durationSec: 0.9,
    energyCost: 18,
  },
  vortex_pull: {
    type: 'vortex_pull',
    label: 'Singularity Vortex',
    shortDesc: 'Deploys a swirling gravity well that drags rivals inward and drains energy',
    cooldownSec: 8.5,
    durationSec: 3.2,
    energyCost: 19,
  },
  overload_burst: {
    type: 'overload_burst',
    label: 'Core Overload',
    shortDesc: 'Charges and detonates a massive plasma shockwave (stronger at low HP)',
    cooldownSec: 9.0,
    durationSec: 0.65,
    energyCost: 20,
  },
  oil_slick: {
    type: 'oil_slick',
    label: 'Oil Slick',
    shortDesc: 'Drops a slippery puddle that spins out foes & ignites into fire on burn contact',
    cooldownSec: 6.8,
    durationSec: 6.0,
    energyCost: 13,
  },
  frost_nova: {
    type: 'frost_nova',
    label: 'Absolute Zero',
    shortDesc: 'Shatters nearby foes with a crystalline ice nova & 3.2s deep freeze',
    cooldownSec: 8.0,
    durationSec: 3.2,
    energyCost: 17,
  },
  chain_lightning: {
    type: 'chain_lightning',
    label: 'Sky Bolt',
    shortDesc: 'Strikes the rival with a vertical lightning bolt draining 30% energy',
    cooldownSec: 8.2,
    durationSec: 1.4,
    energyCost: 18,
  },
  grapple_suplex: {
    type: 'grapple_suplex',
    label: 'Grapple Suplex',
    shortDesc: 'Harpoons your rival over your head and slams them upside-down behind you',
    cooldownSec: 7.8,
    durationSec: 0.8,
    energyCost: 16,
  },
  saw_cyclone: {
    type: 'saw_cyclone',
    label: 'Saw Cyclone',
    shortDesc: 'Spins into a razor tornado that shreds foes and deflects enemy shots',
    cooldownSec: 7.5,
    durationSec: 1.6,
    energyCost: 17,
  },
  plasma_barrage: {
    type: 'plasma_barrage',
    label: 'Plasma Barrage',
    shortDesc: 'Fires a rapid 3-beam armor-piercing plasma salvo across the arena',
    cooldownSec: 6.8,
    durationSec: 0.7,
    energyCost: 16,
  },
  orbital_beam: {
    type: 'orbital_beam',
    label: 'Orbital Laser',
    shortDesc: 'Calls down a devastating full-arena hyper-beam with crater shockwave',
    cooldownSec: 8.8,
    durationSec: 0.9,
    energyCost: 20,
  },
  solar_flare: {
    type: 'solar_flare',
    label: 'Solar Flare',
    shortDesc: 'Restores +35% energy & +12 HP while scorching nearby rivals',
    cooldownSec: 8.0,
    durationSec: 1.4,
    energyCost: 10,
  },
  aegis_fortress: {
    type: 'aegis_fortress',
    label: 'Aegis Fortress',
    shortDesc: 'Raises a golden dome that heals +10 HP, parries shots & blasts foes back',
    cooldownSec: 8.5,
    durationSec: 2.6,
    energyCost: 14,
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
  cryo_beam: {
    type: 'cryo_beam',
    label: 'Cryo Beam',
    shortDesc: 'Sub-zero beam slowing rival 45% for 2.6s & breaking shields',
    cooldownSec: 1.9,
    energyCost: 11,
    rangePx: 360,
    baseDamage: 10,
    knockbackMult: 0.5,
    color: '#7DD3FC',
    shieldBreakMult: 1.4,
    optimalRangeMinPx: 160,
    optimalRangeMaxPx: 320,
  },
  scatter_flak: {
    type: 'scatter_flak',
    label: 'Flak Scatter',
    shortDesc: '5-pellet wide shrapnel blast punishing close-range foes',
    cooldownSec: 1.6,
    energyCost: 10,
    rangePx: 340,
    baseDamage: 4,
    knockbackMult: 0.45,
    color: '#FDBA74',
    recoilSpeed: 65,
    optimalRangeMinPx: 70,
    optimalRangeMaxPx: 185,
  },
  grapple_harpoon: {
    type: 'grapple_harpoon',
    label: 'Grapple Hook',
    shortDesc: 'Tethered magnetic harpoon yanking rivals into melee range',
    cooldownSec: 2.5,
    energyCost: 12,
    rangePx: 520,
    baseDamage: 11,
    knockbackMult: -1.6,
    color: '#34D399',
    armorPiercePct: 0.35,
    optimalRangeMinPx: 180,
    optimalRangeMaxPx: 460,
  },
  cluster_mortar: {
    type: 'cluster_mortar',
    label: 'Cluster Mortar',
    shortDesc: 'Arcs OVER pillars with a massive 92px splash & burn blast',
    cooldownSec: 2.6,
    energyCost: 13,
    rangePx: 680,
    baseDamage: 16,
    knockbackMult: 1.15,
    color: '#FB923C',
    recoilSpeed: 55,
    optimalRangeMinPx: 250,
    optimalRangeMaxPx: 560,
  },
  vulcan_burst: {
    type: 'vulcan_burst',
    label: 'Vulcan Burst',
    shortDesc: 'Rapid 3-round kinetic burst with tight tracking & low cost',
    cooldownSec: 1.1,
    energyCost: 7,
    rangePx: 640,
    baseDamage: 4,
    knockbackMult: 0.28,
    color: '#FDE047',
    recoilSpeed: 28,
    optimalRangeMinPx: 180,
    optimalRangeMaxPx: 420,
  },
  sonic_repulsor: {
    type: 'sonic_repulsor',
    label: 'Sonic Blaster',
    shortDesc: '2.15x knockback shock cone that vaporizes enemy projectiles',
    cooldownSec: 2.0,
    energyCost: 10,
    rangePx: 240,
    baseDamage: 8,
    knockbackMult: 2.15,
    color: '#A78BFA',
    recoilSpeed: 50,
    optimalRangeMinPx: 65,
    optimalRangeMaxPx: 195,
  },
};

export interface RobotPassives {
  hpRegenPerSec: number;
  energyRegenMult: number;
  solarEnergyPerSec: number;
  cooldownMult: number;
  abilityCooldownMult: number;
  abilityCostMult: number;
  boostDrainMult: number;
  boostSpeedMult: number;
  strafeMult: number;
  turnRateMult: number;
  knockbackResist: number;
  wallSlamMult: number;
  burnDecayMult: number;
  thornsDamage: number;
  siphonEnergyPerHit: number;
  ramDamageMult: number;
  energyDamageTakenMult: number;
  critBonusMult: number;
  closeRangeDamageMult: number;
  armorPierceBonus: number;
  weaponRangeMult: number;
  empRadiusMult: number;
}

export function resolveRobotPassives(
  components: PlacedComponent[] | undefined,
  chassisType?: string
): RobotPassives {
  const ids = new Set((components || []).map((c) => c.componentId));
  let hpRegenPerSec = 0;
  let energyRegenMult = 1.0;
  let solarEnergyPerSec = 0;
  let cooldownMult = 1.0;
  let abilityCooldownMult = 1.0;
  let abilityCostMult = 1.0;
  let boostDrainMult = 1.0;
  let boostSpeedMult = 1.0;
  let strafeMult = 1.0;
  let turnRateMult = 1.0;
  let knockbackResist = 1.0;
  let wallSlamMult = 1.0;
  let burnDecayMult = 1.0;
  let thornsDamage = 0;
  let siphonEnergyPerHit = 0;
  let ramDamageMult = 1.0;
  let energyDamageTakenMult = 1.0;
  let critBonusMult = 1.0;
  let closeRangeDamageMult = 1.0;
  let armorPierceBonus = 0;
  let weaponRangeMult = 1.0;
  let empRadiusMult = 1.0;

  // Chassis innate combat perks (100% of chassis frames have real battle value)
  if (chassisType === 'body_basic') {
    cooldownMult *= 0.95;
    abilityCostMult *= 0.95;
  } else if (chassisType === 'body_heavy') {
    knockbackResist *= 0.9;
    ramDamageMult *= 1.1;
  } else if (chassisType === 'body_lightweight') {
    boostSpeedMult *= 1.08;
    boostDrainMult *= 0.85;
  } else if (chassisType === 'body_racing') {
    boostSpeedMult *= 1.12;
    turnRateMult *= 1.1;
  } else if (chassisType === 'body_spider') {
    knockbackResist *= 0.82;
    strafeMult = Math.max(strafeMult, 1.15);
  } else if (chassisType === 'body_stealth') {
    critBonusMult *= 1.12;
    abilityCooldownMult *= 0.9;
  } else if (chassisType === 'body_juggernaut') {
    knockbackResist *= 0.8;
    wallSlamMult *= 0.88;
  } else if (chassisType === 'body_interceptor') {
    boostSpeedMult *= 1.1;
    strafeMult = Math.max(strafeMult, 1.15);
    cooldownMult *= 0.92;
  } else if (chassisType === 'body_brawler') {
    ramDamageMult *= 1.15;
    closeRangeDamageMult *= 1.1;
  } else if (chassisType === 'body_orbital') {
    solarEnergyPerSec += 1.2;
    weaponRangeMult *= 1.1;
  }

  // Utility & Energy Modules
  if (ids.has('add_nano_repair')) hpRegenPerSec += 1.3;
  if (ids.has('add_solar_array')) solarEnergyPerSec += 2.2;
  if (ids.has('add_battery_lipo')) {
    boostDrainMult *= 0.78;
    energyRegenMult += 0.1;
  }
  if (ids.has('add_supercap_bank')) {
    energyRegenMult += 0.15;
    abilityCooldownMult *= 0.8;
  }
  if (ids.has('add_overclock_core')) {
    energyRegenMult += 0.35;
    cooldownMult *= 0.9;
  }
  if (ids.has('add_cooling_fan')) {
    cooldownMult *= 0.9;
    burnDecayMult = Math.max(burnDecayMult, 1.65);
  }
  if (ids.has('add_led_bar')) abilityCostMult *= 0.8;
  if (ids.has('add_phase_capacitor')) siphonEnergyPerHit += 5;

  // Armor, Defense & Thruster Modules
  if (ids.has('add_armor_plate')) {
    knockbackResist *= 0.88;
    wallSlamMult *= 0.85;
  }
  if (ids.has('add_plasma_shield')) energyDamageTakenMult *= 0.85;
  if (ids.has('add_hydraulic_ram')) ramDamageMult *= 1.18;
  if (ids.has('add_reactive_thorns')) thornsDamage += 4;
  if (ids.has('add_gyro_fin')) knockbackResist *= 0.78;
  if (ids.has('add_nitro_thruster')) boostSpeedMult *= 1.18;
  if (ids.has('add_emp_coil')) empRadiusMult = 1.25;

  // Drives & Mobility (knockback resistance stacks cleanly, capped at 0.48)
  if (ids.has('move_quad_tracks')) knockbackResist *= 0.7;
  if (ids.has('move_maglev_skid')) knockbackResist *= 0.76;
  if (ids.has('move_tank_tracks')) knockbackResist *= 0.78;

  if (ids.has('move_mecanum')) {
    strafeMult = Math.max(strafeMult, 1.28);
    knockbackResist *= 0.9;
  }
  if (ids.has('move_omni_drive')) {
    strafeMult = Math.max(strafeMult, 1.22);
    turnRateMult *= 1.24;
  }
  if (ids.has('move_gyro_spheres')) {
    strafeMult = Math.max(strafeMult, 1.22);
    turnRateMult *= 1.22;
  }
  if (ids.has('move_hover_thruster')) {
    boostDrainMult *= 0.72;
    boostSpeedMult *= 1.08;
    strafeMult = Math.max(strafeMult, 1.12);
  }
  if (ids.has('move_vector_jets')) {
    boostDrainMult *= 0.82;
    boostSpeedMult *= 1.18;
    turnRateMult *= 1.12;
  }
  if (ids.has('move_turbo_motor')) boostSpeedMult *= 1.1;
  if (ids.has('move_standard_wheel')) {
    knockbackResist *= 0.92;
    boostDrainMult *= 0.92;
  }
  if (ids.has('move_hydraulic_leg')) {
    wallSlamMult *= 0.6;
    knockbackResist *= 0.85;
  }
  if (ids.has('move_quantum_treads')) {
    knockbackResist *= 0.65;
    wallSlamMult *= 0.72;
    ramDamageMult *= 1.15;
  }
  if (ids.has('move_warp_thrusters')) {
    boostSpeedMult *= 1.24;
    boostDrainMult *= 0.72;
    strafeMult = Math.max(strafeMult, 1.26);
  }

  // Sensors & Targeting Computers
  if (ids.has('sensor_ballistic_cpu')) cooldownMult *= 0.88;
  if (ids.has('sensor_thermal')) critBonusMult *= 1.15;
  if (ids.has('sensor_imu')) {
    knockbackResist *= 0.82;
    turnRateMult *= 1.12;
  }
  if (ids.has('sensor_infrared')) closeRangeDamageMult *= 1.15;
  if (ids.has('sensor_light')) abilityCooldownMult *= 0.8;
  if (ids.has('sensor_touch')) thornsDamage += 3;
  if (ids.has('sensor_quantum_eye')) {
    critBonusMult *= 1.22;
    armorPierceBonus += 0.12;
    weaponRangeMult *= 1.12;
  }
  if (ids.has('sensor_chronos_lidar')) {
    cooldownMult *= 0.85;
    abilityCooldownMult *= 0.82;
    turnRateMult *= 1.18;
  }
  if (ids.has('sensor_laser_range')) armorPierceBonus += 0.1;
  if (ids.has('sensor_ultrasonic')) armorPierceBonus += 0.08;
  if (ids.has('sensor_quantum_lidar')) weaponRangeMult *= 1.12;
  if (ids.has('sensor_radar_dish')) weaponRangeMult *= 1.1;
  if (ids.has('sensor_camera')) weaponRangeMult *= 1.08;

  return {
    hpRegenPerSec,
    energyRegenMult,
    solarEnergyPerSec,
    cooldownMult: Math.max(0.68, cooldownMult),
    abilityCooldownMult: Math.max(0.6, abilityCooldownMult),
    abilityCostMult: Math.max(0.65, abilityCostMult),
    boostDrainMult: Math.max(0.55, boostDrainMult),
    boostSpeedMult: Math.min(1.4, boostSpeedMult),
    strafeMult: Math.min(1.4, strafeMult),
    turnRateMult: Math.min(1.38, turnRateMult),
    knockbackResist: Math.max(0.48, knockbackResist),
    wallSlamMult: Math.max(0.5, wallSlamMult),
    burnDecayMult,
    thornsDamage,
    siphonEnergyPerHit,
    ramDamageMult: Math.min(1.35, ramDamageMult),
    energyDamageTakenMult: Math.max(0.7, energyDamageTakenMult),
    critBonusMult: Math.min(1.3, critBonusMult),
    closeRangeDamageMult: Math.min(1.25, closeRangeDamageMult),
    armorPierceBonus: Math.min(0.25, armorPierceBonus),
    weaponRangeMult: Math.min(1.2, weaponRangeMult),
    empRadiusMult,
  };
}

export function resolveRobotAbility(
  chassisType: string | undefined,
  components: PlacedComponent[] | undefined
): AbilitySpec {
  const ids = new Set((components || []).map((c) => c.componentId));
  // Explicit high-tier / signature ability components take priority
  if (ids.has('add_infinity_reactor') || ids.has('add_overclock_core')) {
    return BATTLE_ABILITY_SPECS.overload_burst;
  }
  if (ids.has('weapon_singularity_cannon') || ids.has('add_phase_capacitor')) {
    return BATTLE_ABILITY_SPECS.vortex_pull;
  }
  if (ids.has('weapon_pneumatic_hammer')) {
    return BATTLE_ABILITY_SPECS.hydraulic_flipper;
  }
  if (ids.has('weapon_flamethrower') || ids.has('weapon_cluster_mortar')) {
    return BATTLE_ABILITY_SPECS.napalm_surge;
  }
  if (ids.has('add_nitro_thruster')) {
    return BATTLE_ABILITY_SPECS.gravity_slam;
  }
  if (ids.has('weapon_cryo_beam') || ids.has('add_cooling_fan')) {
    return BATTLE_ABILITY_SPECS.frost_nova;
  }
  if (ids.has('weapon_arc_taser') || ids.has('add_supercap_bank')) {
    return BATTLE_ABILITY_SPECS.chain_lightning;
  }
  if (ids.has('weapon_sonic_repulsor') || ids.has('weapon_nova_lance')) {
    return BATTLE_ABILITY_SPECS.grapple_suplex;
  }
  if (ids.has('weapon_scatter_flak') || ids.has('weapon_vulcan_gatling')) {
    return BATTLE_ABILITY_SPECS.saw_cyclone;
  }
  if (ids.has('add_gyro_fin') || ids.has('add_nano_repair')) {
    return BATTLE_ABILITY_SPECS.oil_slick;
  }
  if (ids.has('add_aegis_core')) {
    return BATTLE_ABILITY_SPECS.aegis_fortress;
  }
  if (ids.has('weapon_railgun')) {
    return BATTLE_ABILITY_SPECS.orbital_beam;
  }
  if (ids.has('weapon_plasma_cannon') || ids.has('weapon_missile_pod') || ids.has('add_battery_lipo')) {
    return BATTLE_ABILITY_SPECS.plasma_barrage;
  }
  if (ids.has('add_solar_array')) {
    return BATTLE_ABILITY_SPECS.solar_flare;
  }
  if (ids.has('weapon_piston_ram')) {
    return BATTLE_ABILITY_SPECS.hydraulic_flipper;
  }
  // Explicit EMP Coil takes priority so armor/heavy chassis doesn't silently override it
  if (ids.has('add_emp_coil')) {
    return BATTLE_ABILITY_SPECS.emp_pulse;
  }
  if (
    ids.has('add_armor_plate') ||
    ids.has('add_plasma_shield') ||
    ids.has('add_hydraulic_ram') ||
    ids.has('add_reactive_thorns') ||
    chassisType === 'body_heavy' ||
    chassisType === 'body_juggernaut' ||
    chassisType === 'body_brawler'
  ) {
    return BATTLE_ABILITY_SPECS.kinetic_brace;
  }
  if (
    ids.has('sensor_camera') ||
    ids.has('sensor_ultrasonic') ||
    ids.has('sensor_radar_dish') ||
    ids.has('sensor_laser_range') ||
    ids.has('sensor_quantum_lidar')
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
  weapon_cryo_beam: 'cryo_beam',
  weapon_scatter_flak: 'scatter_flak',
  weapon_harpoon_winch: 'grapple_harpoon',
  weapon_cluster_mortar: 'cluster_mortar',
  weapon_vulcan_gatling: 'vulcan_burst',
  weapon_sonic_repulsor: 'sonic_repulsor',
  weapon_singularity_cannon: 'railgun_slug',
  weapon_nova_lance: 'plasma_laser',
};

export const MAX_EQUIPPED_WEAPONS = 2;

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
