import { CHASSIS_ATTACHMENT_POINTS, COMPONENT_CATALOG } from '../constants/components';
import { CompiledRobotProgram, PlacedComponent, RobotInstruction } from '../types';

export interface TacticDirectiveSpec {
  movement?: 'chase' | 'orbit_left' | 'orbit_right' | 'hold_center' | 'retreat' | 'patrol';
  speed?: number;
  strikeRangePx?: number;
  useAbility?: boolean;
  hpBelowPct?: number;
  avoidWalls?: boolean;
}

export interface CustomRobotBlueprintInput {
  chassis?: string;
  movementId?: string;
  weaponId?: string;
  secondaryWeaponId?: string;
  sensorId?: string;
  extraIds?: string[];
  tactic?: TacticDirectiveSpec;
}

interface WorkspaceBlockNode {
  type: string;
  id: string;
  x?: number;
  y?: number;
  fields?: Record<string, unknown>;
  inputs?: Record<string, { block: WorkspaceBlockNode }>;
  next?: { block: WorkspaceBlockNode };
}

function createIdGenerator(seedPrefix = 'ai'): (p?: string) => string {
  let counter = 0;
  return (p = seedPrefix) => `${p}_${++counter}`;
}

function countAstNodes(instructions: RobotInstruction[]): number {
  let total = 0;
  for (const inst of instructions) {
    total += 1;
    if (inst.type === 'IF') {
      total += countAstNodes(inst.thenBranch);
      if (inst.elseBranch) total += countAstNodes(inst.elseBranch);
    } else if (inst.type === 'REPEAT' || inst.type === 'FOREVER') {
      total += countAstNodes(inst.body);
    }
  }
  return total;
}

function chainNodes(nodes: WorkspaceBlockNode[]): WorkspaceBlockNode | undefined {
  if (nodes.length === 0) return undefined;
  for (let i = 0; i < nodes.length - 1; i++) {
    nodes[i].next = { block: nodes[i + 1] };
  }
  return nodes[0];
}

function resolveCatalogItem(id: string | undefined, expectedCategory: string): string | undefined {
  if (!id) return undefined;
  const hit = COMPONENT_CATALOG.find((c) => c.id === id && c.category === expectedCategory);
  return hit?.id;
}

/**
 * Builds valid chassis-aligned PlacedComponents and matching Blockly workspace JSON + compiled AST.
 */
export function buildCustomRobotBlueprint(input: CustomRobotBlueprintInput): {
  chassis: string;
  components: PlacedComponent[];
  program: { workspaceJson: Record<string, unknown>; compiled: CompiledRobotProgram };
} {
  const nid = createIdGenerator('ai');
  const validChassis = CHASSIS_ATTACHMENT_POINTS[input.chassis || ''] ? input.chassis! : 'body_basic';
  const slots = CHASSIS_ATTACHMENT_POINTS[validChassis] || CHASSIS_ATTACHMENT_POINTS.body_basic;

  const moveId = resolveCatalogItem(input.movementId, 'movement') || 'move_standard_wheel';
  const weaponId = resolveCatalogItem(input.weaponId, 'weapon');
  const rawSecId = resolveCatalogItem(input.secondaryWeaponId, 'weapon');
  const secondaryWeaponId = rawSecId && rawSecId !== weaponId ? rawSecId : undefined;
  const sensorId = resolveCatalogItem(input.sensorId, 'sensor') || 'sensor_ultrasonic';

  const components: PlacedComponent[] = [];
  const slotLeft = slots.find((s) => s.slotType === 'wheel_left');
  const slotRight = slots.find((s) => s.slotType === 'wheel_right');
  const slotFront = slots.find((s) => s.slotType === 'front');
  const slotTop = slots.find((s) => s.slotType === 'top');
  const slotRear = slots.find((s) => s.slotType === 'rear');
  const slotSideL = slots.find((s) => s.slotType === 'side_left');
  const slotSideR = slots.find((s) => s.slotType === 'side_right');

  if (slotLeft) components.push({ instanceId: nid('wl'), componentId: moveId, slotId: slotLeft.id, x: slotLeft.x, y: slotLeft.y, rotation: 0 });
  if (slotRight) components.push({ instanceId: nid('wr'), componentId: moveId, slotId: slotRight.id, x: slotRight.x, y: slotRight.y, rotation: 0 });

  if (weaponId) {
    const wTarget = slotFront || slotTop;
    if (wTarget) {
      components.push({ instanceId: nid('wpn'), componentId: weaponId, slotId: wTarget.id, x: wTarget.x, y: wTarget.y, rotation: 0 });
    }
  }
  if (secondaryWeaponId) {
    const w2Target = slotTop || slotSideL || slotFront;
    if (w2Target) {
      components.push({ instanceId: nid('wpn2'), componentId: secondaryWeaponId, slotId: w2Target.id, x: w2Target.x, y: w2Target.y, rotation: 0 });
    }
  }
  if (sensorId) {
    const sTarget = !weaponId && slotFront ? slotFront : slotTop || slotFront;
    if (sTarget) {
      components.push({ instanceId: nid('sns'), componentId: sensorId, slotId: sTarget.id, x: sTarget.x, y: sTarget.y, rotation: 0 });
    }
  }

  const rawExtras = Array.isArray(input.extraIds) ? input.extraIds : ['add_battery_lipo'];
  const extras = Array.from(new Set(rawExtras.filter((eid): eid is string => typeof eid === 'string'))).slice(0, 3);
  const extraTargets = [slotRear, slotSideL, slotSideR, slotTop].filter(Boolean);
  extras.forEach((eid, idx) => {
    const validExtra = COMPONENT_CATALOG.find((c) => c.id === eid && c.category === 'additional');
    if (!validExtra) return;
    const target = extraTargets[idx % extraTargets.length] || slotRear || slotTop;
    if (target) {
      components.push({
        instanceId: nid('ext'),
        componentId: validExtra.id,
        slotId: target.id,
        x: target.x,
        y: target.y,
        rotation: 0,
      });
    }
  });

  const t = input.tactic || {};
  const movement = t.movement || 'chase';
  const speed = Math.max(30, Math.min(100, Math.round(Number(t.speed) || 90)));
  const strikeRangePx = Math.max(70, Math.min(550, Math.round(Number(t.strikeRangePx) || 180)));
  const useAbility = t.useAbility !== false;
  const hpBelowPct = Math.max(15, Math.min(85, Math.round(Number(t.hpBelowPct) || 45)));
  const avoidWalls = t.avoidWalls !== false;

  const astLoop: RobotInstruction[] = [];
  const blockNodes: WorkspaceBlockNode[] = [];

  if (movement === 'patrol') {
    const ifNode: WorkspaceBlockNode = {
      type: 'doombot_if_else',
      id: nid('if_p'),
      inputs: {
        COND: { block: { type: 'doombot_obstacle_detected', id: nid('obs') } },
        THEN: { block: { type: 'doombot_turn_right', id: nid('tr'), fields: { ANGLE: 90 } } },
        ELSE: { block: { type: 'doombot_move_forward', id: nid('fw'), fields: { SPEED: speed } } },
      },
    };
    blockNodes.push(ifNode);
    astLoop.push({
      id: nid('ast_if'),
      type: 'IF',
      condition: { kind: 'OBSTACLE_DETECTED' },
      thenBranch: [{ id: nid('ast_tr'), type: 'TURN_RIGHT', angle: 90 }],
      elseBranch: [{ id: nid('ast_fw'), type: 'MOVE_FORWARD', speed }],
    });
  } else if (movement === 'orbit_left' || movement === 'orbit_right') {
    const dir = movement === 'orbit_left' ? 'LEFT' : 'RIGHT';
    blockNodes.push({ type: 'doombot_orbit_enemy', id: nid('orb'), fields: { DIR: dir } });
    astLoop.push({ id: nid('ast_orb'), type: 'ORBIT_ENEMY', direction: dir });
  } else if (movement === 'hold_center') {
    blockNodes.push({ type: 'doombot_hold_center', id: nid('cen') });
    astLoop.push({ id: nid('ast_cen'), type: 'HOLD_CENTER' });
  } else if (movement === 'retreat') {
    blockNodes.push({ type: 'doombot_face_enemy', id: nid('face') });
    blockNodes.push({
      type: 'doombot_if',
      id: nid('if_ret'),
      inputs: {
        COND: { block: { type: 'doombot_enemy_within', id: nid('ew_r'), fields: { DIST: 135 } } },
        THEN: { block: { type: 'doombot_retreat_enemy', id: nid('ret') } },
      },
    });
    astLoop.push({ id: nid('ast_face'), type: 'FACE_ENEMY' });
    astLoop.push({
      id: nid('ast_if_r'),
      type: 'IF',
      condition: { kind: 'ENEMY_WITHIN', distancePx: 135 },
      thenBranch: [{ id: nid('ast_ret'), type: 'RETREAT_FROM_ENEMY' }],
    });
  } else {
    blockNodes.push({ type: 'doombot_chase_enemy', id: nid('chs'), fields: { SPEED: speed } });
    astLoop.push({ id: nid('ast_chs'), type: 'CHASE_ENEMY', speed });
  }

  if (movement !== 'patrol') {
    blockNodes.push({
      type: 'doombot_if',
      id: nid('if_atk'),
      inputs: {
        COND: { block: { type: 'doombot_enemy_within', id: nid('ew'), fields: { DIST: strikeRangePx } } },
        THEN: { block: { type: 'doombot_strike', id: nid('stk') } },
      },
    });
    astLoop.push({
      id: nid('ast_if_atk'),
      type: 'IF',
      condition: { kind: 'ENEMY_WITHIN', distancePx: strikeRangePx },
      thenBranch: [{ id: nid('ast_stk'), type: 'STRIKE' }],
    });

    if (useAbility) {
      blockNodes.push({
        type: 'doombot_if',
        id: nid('if_ab'),
        inputs: {
          COND: { block: { type: 'doombot_hp_below', id: nid('hp'), fields: { PCT: hpBelowPct } } },
          THEN: { block: { type: 'doombot_activate_ability', id: nid('ab') } },
        },
      });
      astLoop.push({
        id: nid('ast_if_ab'),
        type: 'IF',
        condition: { kind: 'HP_BELOW', pct: hpBelowPct },
        thenBranch: [{ id: nid('ast_ab'), type: 'ACTIVATE_ABILITY' }],
      });
    }
  }

  blockNodes.push({ type: 'doombot_wait', id: nid('wt'), fields: { SECONDS: 0.08 } });
  astLoop.push({ id: nid('ast_wt'), type: 'WAIT', seconds: 0.08 });

  const onObstacle: RobotInstruction[] = avoidWalls
    ? [
        { id: nid('obs_b'), type: 'MOVE_BACKWARD', speed: 70 },
        { id: nid('obs_t'), type: 'TURN_RIGHT', angle: 85 },
      ]
    : [];

  const rootBlocks: WorkspaceBlockNode[] = [
    {
      type: 'doombot_when_start',
      id: nid('start'),
      x: 32,
      y: 32,
      next: {
        block: {
          type: 'doombot_forever',
          id: nid('forever'),
          inputs: { DO: { block: chainNodes(blockNodes)! } },
        },
      },
    },
  ];

  if (avoidWalls) {
    const obsChain = chainNodes([
      { type: 'doombot_move_backward', id: nid('obs_blk_b'), fields: { SPEED: 70 } },
      { type: 'doombot_turn_right', id: nid('obs_blk_t'), fields: { ANGLE: 85 } },
    ]);
    rootBlocks.push({
      type: 'doombot_when_obstacle',
      id: nid('when_obs'),
      x: 340,
      y: 32,
      ...(obsChain ? { next: { block: obsChain } } : {}),
    });
  }

  const onStart: RobotInstruction[] = [{ id: nid('loop'), type: 'FOREVER', body: astLoop }];
  const onLowBattery: RobotInstruction[] = [{ id: nid('low_spd'), type: 'SET_MOTOR_SPEED', speed: 55 }];

  const compiled: CompiledRobotProgram = {
    version: 1,
    onStart,
    onObstacle,
    onLowBattery,
    variables: [],
    blockCount: countAstNodes(onStart) + countAstNodes(onObstacle) + countAstNodes(onLowBattery),
  };

  return {
    chassis: validChassis,
    components,
    program: {
      workspaceJson: { blocks: { languageVersion: 0, blocks: rootBlocks } },
      compiled,
    },
  };
}

export interface LocalRobotBuildResult {
  suggestedName: string;
  reply: string;
  tips: string[];
  chassis: string;
  components: PlacedComponent[];
  program: { workspaceJson: Record<string, unknown>; compiled: CompiledRobotProgram };
}

/**
 * Deterministic 61-part robot blueprint synthesizer used as a fast offline/fallback builder
 * across Backend, Cloudflare Pages Functions, and Workshop AI Builder.
 */
export function synthesizeLocalRobotBuild(
  prompt: string,
  playstyle: 'balanced' | 'aggressive' | 'defensive' = 'balanced'
): LocalRobotBuildResult {
  const lower = prompt.toLowerCase();

  const wantsMaze = /maze|navigate|avoid|explorer|patrol|obstacle/.test(lower);
  const wantsSumo = /sumo|ring|push|knockback|brawler|heavy|tank|juggernaut/.test(lower);
  const wantsCryo = /cryo|freeze|frost|ice|slow/.test(lower);
  const wantsMortar = /mortar|artillery|siege|lob|splash|over pillar/.test(lower);
  const wantsRail = /rail|sniper|snipe|pierce|long range/.test(lower);
  const wantsGrapple = /harpoon|grapple|yank|pull|hook/.test(lower);
  const wantsSonic = /sonic|repulsor|blast|deflect/.test(lower);
  const wantsFlak = /flak|scatter|shotgun|burst/.test(lower);
  const wantsVulcan = /vulcan|gatling|minigun|rapid|bullet/.test(lower);
  const wantsFlame = /flame|pyro|burn|fire|torch/.test(lower);
  const wantsTesla = /tesla|arc|emp|electric|shock|drain|disrupt/.test(lower);
  const wantsMissile = /missile|rocket|homing|salvo/.test(lower);
  const wantsHammer = /hammer|seismic|smash/.test(lower);
  const wantsSaw = /saw|buzzsaw|blade|shred/.test(lower);
  const wantsSpeed = /fast|speed|flank|agil|rush|interceptor|race|stealth|dodge/.test(lower);
  const wantsHeal = /heal|regen|nano|repair|sustain/.test(lower);
  const wantsThorns = /thorn|spike|reflect|counter/.test(lower);

  let chassis = 'body_basic';
  let movementId = 'move_mecanum';
  let weaponId = wantsSaw ? 'weapon_saw_blade' : 'weapon_vulcan_gatling';
  let secondaryWeaponId: string | undefined;
  let sensorId = 'sensor_ballistic_cpu';
  const extraIds: string[] = [];
  let suggestedName = 'AI Striker Mk-II';
  let tactic: TacticDirectiveSpec = { movement: 'chase', speed: 88, strikeRangePx: 220, useAbility: true, hpBelowPct: 45, avoidWalls: true };
  let reply = 'Built a balanced all-rounder using synergistic weaponry, lead targeting, and energy support.';
  const tips: string[] = [];

  if (wantsMaze) {
    chassis = 'body_spider';
    movementId = 'move_omni_drive';
    weaponId = '';
    sensorId = 'sensor_ultrasonic';
    extraIds.push('add_solar_array', 'add_battery_lipo');
    suggestedName = 'Pathfinder Mk-X';
    tactic = { movement: 'patrol', speed: 78, strikeRangePx: 140, useAbility: false, avoidWalls: true };
    reply = 'Designed an autonomous Hexapod explorer with ultrasonic obstacle detection, omni steering, and solar regeneration for marathon runs.';
    tips.push('Ultrasonic range covers corridors early; omni drive pivots cleanly in tight turns.');
  } else if (wantsSumo || (wantsSonic && !wantsCryo && !wantsRail)) {
    chassis = 'body_brawler';
    movementId = 'move_quad_tracks';
    weaponId = wantsSonic ? 'weapon_sonic_repulsor' : 'weapon_piston_ram';
    secondaryWeaponId = wantsSonic ? 'weapon_piston_ram' : 'weapon_sonic_repulsor';
    sensorId = 'sensor_imu';
    extraIds.push('add_reactive_thorns', 'add_gyro_fin');
    suggestedName = 'Iron Titan';
    tactic = { movement: 'hold_center', speed: 92, strikeRangePx: 160, useAbility: true, hpBelowPct: 50, avoidWalls: true };
    reply = 'Built a Sumo ring-out juggernaut with Quad-Pivot Treads (-30% knockback), Sonic Blaster projectile deflection, Piston Ram, and Reactive Thorns.';
    tips.push('Use Sonic Blaster [F] to deflect incoming rockets and blast rivals out of the shrinking ring.');
  } else if (wantsMortar || (wantsRail && !wantsSpeed)) {
    chassis = 'body_orbital';
    movementId = 'move_maglev_skid';
    weaponId = wantsMortar ? 'weapon_cluster_mortar' : 'weapon_railgun';
    secondaryWeaponId = wantsMortar ? 'weapon_railgun' : 'weapon_cluster_mortar';
    sensorId = 'sensor_quantum_lidar';
    extraIds.push('add_overclock_core', 'add_nano_repair');
    suggestedName = 'Siege Bastion';
    tactic = { movement: 'orbit_right', speed: 76, strikeRangePx: 440, useAbility: true, hpBelowPct: 55, avoidWalls: true };
    reply = 'Assembled a long-range artillery siege rig pairing pillar-ignoring Cluster Mortars with armor-piercing Railgun slugs and Nano-Weld regen.';
    tips.push('Lob mortars over cover to force enemies out into your Railgun sightline.');
  } else if (wantsCryo || wantsGrapple) {
    chassis = 'body_stealth';
    movementId = 'move_gyro_spheres';
    weaponId = wantsCryo ? 'weapon_cryo_beam' : 'weapon_harpoon_winch';
    secondaryWeaponId = wantsCryo ? 'weapon_harpoon_winch' : 'weapon_cryo_beam';
    sensorId = 'sensor_ballistic_cpu';
    extraIds.push('add_overclock_core', 'add_phase_capacitor');
    suggestedName = 'Frostbite Viper';
    tactic = { movement: 'orbit_left', speed: 88, strikeRangePx: 320, useAbility: true, hpBelowPct: 45, avoidWalls: true };
    reply = 'Crafted a freeze-and-yank hunter: Cryo Beam slows rivals by 45% and breaks shields so Magnetic Harpoon pulls them cleanly into range.';
    tips.push('Chain Cryo first to stop dashes, then yank with Harpoon [G] while your Ballistic CPU shaves 12% off cooldowns.');
  } else if (wantsTesla) {
    chassis = 'body_orbital';
    movementId = 'move_omni_drive';
    weaponId = 'weapon_arc_taser';
    secondaryWeaponId = wantsMissile ? 'weapon_missile_pod' : 'weapon_plasma_cannon';
    sensorId = 'sensor_radar_dish';
    extraIds.push('add_phase_capacitor', 'add_emp_coil');
    suggestedName = 'Volt Warden';
    tactic = { movement: 'orbit_right', speed: 84, strikeRangePx: 260, useAbility: true, hpBelowPct: 50, avoidWalls: true };
    reply = 'Built an energy-denial disruptor that starves enemies with Tesla Arc + boosted EMP Pulse while Vortex Siphon refills your battery every hit.';
    tips.push('Trigger EMP Pulse [Space] right after landing Arc to keep opponents permanently slowed.');
  } else if (wantsFlame || wantsFlak) {
    chassis = 'body_racing';
    movementId = 'move_hover_thruster';
    weaponId = wantsFlak ? 'weapon_scatter_flak' : 'weapon_flamethrower';
    secondaryWeaponId = wantsFlak ? 'weapon_flamethrower' : 'weapon_scatter_flak';
    sensorId = 'sensor_infrared';
    extraIds.push('add_nitro_thruster', 'add_cooling_fan');
    suggestedName = 'Inferno Reaper';
    tactic = { movement: 'chase', speed: 96, strikeRangePx: 185, useAbility: true, hpBelowPct: 40, avoidWalls: true };
    reply = 'Engineered a close-range pyromaniac combining 5-pellet Flak Scatter with Inferno Burn DoT and +15% infrared close-quarters damage.';
    tips.push('Flak Scatter shreds up close — boost in with Hover Pods and follow immediately with Flame Sweep.');
  } else if (wantsHammer) {
    chassis = 'body_juggernaut';
    movementId = 'move_quad_tracks';
    weaponId = 'weapon_pneumatic_hammer';
    secondaryWeaponId = wantsGrapple ? 'weapon_harpoon_winch' : 'weapon_saw_blade';
    sensorId = 'sensor_thermal';
    extraIds.push('add_reactive_thorns', 'add_nano_repair');
    suggestedName = 'Seismic Breaker';
    tactic = { movement: 'chase', speed: 90, strikeRangePx: 130, useAbility: true, hpBelowPct: 50, avoidWalls: true };
    reply = 'Forged a heavy fortress brawler centered around 360° Seismic Hammer shockwaves, thermal crit tracking, and reactive thorns plating.';
    tips.push('Parry an incoming strike with Kinetic Brace [Space] then counter with an immediate Hammer smash.');
  } else if (wantsSpeed || wantsVulcan) {
    chassis = 'body_interceptor';
    movementId = 'move_vector_jets';
    weaponId = 'weapon_vulcan_gatling';
    secondaryWeaponId = wantsMissile ? 'weapon_missile_pod' : 'weapon_cryo_beam';
    sensorId = 'sensor_ballistic_cpu';
    extraIds.push('add_overclock_core', 'add_solar_array');
    suggestedName = 'Apex Interceptor';
    tactic = { movement: 'orbit_left', speed: 96, strikeRangePx: 300, useAbility: true, hpBelowPct: 40, avoidWalls: true };
    reply = 'Designed a blazing flanker on the Valkyrie Interceptor hull with Vector Ion Thrusters, 3-round Vulcan bursts, and Overclock energy regen.';
    tips.push('Keep moving laterally to exploit flank/rear 1.35x crit multipliers while solar keeps energy topped up.');
  } else if (wantsMissile) {
    chassis = 'body_orbital';
    movementId = 'move_gyro_spheres';
    weaponId = 'weapon_missile_pod';
    secondaryWeaponId = 'weapon_vulcan_gatling';
    sensorId = 'sensor_radar_dish';
    extraIds.push('add_overclock_core', 'add_phase_capacitor');
    suggestedName = 'Salvo Striker';
    tactic = { movement: 'orbit_right', speed: 86, strikeRangePx: 380, useAbility: true, hpBelowPct: 45, avoidWalls: true };
    reply = 'Built a homing rocket specialist with wide-range phased radar, rapid Vulcan backup, and continuous energy siphon.';
    tips.push('Fire homing missiles around pillars to chip enemies before committing.');
  } else {
    weaponId = 'weapon_plasma_cannon';
    secondaryWeaponId = 'weapon_saw_blade';
    extraIds.push('add_nano_repair', 'add_overclock_core');
  }

  // Honor explicit passive requests & playstyle bias
  if (wantsHeal && !extraIds.includes('add_nano_repair')) extraIds.unshift('add_nano_repair');
  if (wantsThorns && !extraIds.includes('add_reactive_thorns')) extraIds.unshift('add_reactive_thorns');
  if (playstyle === 'aggressive') {
    if (!extraIds.includes('add_overclock_core')) extraIds.push('add_overclock_core');
    if (sensorId === 'sensor_imu') sensorId = 'sensor_thermal';
    tactic.speed = Math.min(100, (tactic.speed || 85) + 8);
    tips.push('Aggressive tuning: faster pursuit speed + extra fire-rate synergy.');
  } else if (playstyle === 'defensive') {
    if (!extraIds.includes('add_plasma_shield')) extraIds.unshift('add_plasma_shield');
    if (!extraIds.includes('add_nano_repair')) extraIds.push('add_nano_repair');
    tactic.hpBelowPct = 60;
    tips.push('Defensive tuning: added Plasma Shield (-15% energy DMG) & sustain regen.');
  }

  const blueprint = buildCustomRobotBlueprint({
    chassis,
    movementId,
    weaponId: weaponId || undefined,
    secondaryWeaponId,
    sensorId,
    extraIds: extraIds.slice(0, 3),
    tactic,
  });

  if (tips.length < 2) {
    tips.push('Open Battle Arena to test the build immediately or tweak Blockly tactics in Studio.');
  }

  return {
    suggestedName,
    reply,
    tips: tips.slice(0, 3),
    chassis: blueprint.chassis,
    components: blueprint.components,
    program: blueprint.program,
  };
}
