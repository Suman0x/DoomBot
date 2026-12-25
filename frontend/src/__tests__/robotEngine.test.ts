import { describe, it, expect } from 'vitest';
import {
  calculateRobotStats,
  CHASSIS_ATTACHMENT_POINTS,
  CompiledRobotProgram,
  COMPONENT_CATALOG,
  createMpPlayerState,
  createMpRoomState,
  performMpAttack,
  resolveRobotAbility,
  resolveRobotPassives,
  resolveRobotWeapon,
  stepMpSimulation,
} from '@doombot/shared';
import { SafeRobotInterpreter } from '../robot-engine/interpreter';
import { buildWorkspaceFromDescription, STUDIO_SNIPPETS } from '../robot-engine/nlToBlocks';

describe('DoomBot Robot Engine', () => {
  it('calculates dynamic hardware statistics based on chassis and modules', () => {
    const bareStats = calculateRobotStats('body_basic', []);
    const equippedStats = calculateRobotStats('body_racing', [
      { instanceId: 'w1', componentId: 'move_turbo_motor', slotId: 'slot_wl', x: -54, y: 12, rotation: 0 },
      { instanceId: 'w2', componentId: 'move_turbo_motor', slotId: 'slot_wr', x: 54, y: 12, rotation: 0 },
      { instanceId: 's1', componentId: 'sensor_ultrasonic', slotId: 'slot_front', x: 0, y: -72, rotation: 0 },
      { instanceId: 'b1', componentId: 'add_battery_lipo', slotId: 'slot_rear', x: 0, y: 66, rotation: 0 },
    ]);

    expect(equippedStats.speed).toBeGreaterThan(bareStats.speed);
    expect(equippedStats.sensorRange).toBeGreaterThan(150);
    expect(equippedStats.batteryCapacity).toBeGreaterThan(bareStats.batteryCapacity);
  });

  it('executes compiled Blockly AST safely with sensor branching and variables', () => {
    const program: CompiledRobotProgram = {
      version: 1,
      onStart: [
        { id: 'v1', type: 'SET_VAR', name: 'turns', value: { kind: 'NUMBER', value: 0 } },
        {
          id: 'loop1',
          type: 'FOREVER',
          body: [
            {
              id: 'if1',
              blockId: 'blk_if',
              type: 'IF',
              condition: { kind: 'OBSTACLE_DETECTED' },
              thenBranch: [
                { id: 'c1', type: 'CHANGE_VAR', name: 'turns', delta: { kind: 'NUMBER', value: 1 } },
                { id: 't1', blockId: 'blk_turn', type: 'TURN_RIGHT', angle: 90 },
              ],
              elseBranch: [{ id: 'f1', blockId: 'blk_fwd', type: 'MOVE_FORWARD', speed: 80 }],
            },
          ],
        },
      ],
      onObstacle: [],
      onLowBattery: [],
      variables: ['turns'],
      blockCount: 6,
    };

    const interp = new SafeRobotInterpreter(program);

    const clearOut = interp.step(0.05, {
      distancePx: 200,
      obstacleDetected: false,
      touchActivated: false,
      batteryPct: 100,
    });
    expect(clearOut.throttle).toBeCloseTo(0.8);
    expect(clearOut.turnDeltaDeg).toBe(0);

    const blockedOut = interp.step(0.05, {
      distancePx: 40,
      obstacleDetected: true,
      touchActivated: false,
      batteryPct: 98,
    });
    expect(blockedOut.turnDeltaDeg).toBe(90);
    expect(interp.getVariables().turns).toBe(1);
  });

  it('supports multi-ray left and right sensor distance comparisons', () => {
    const program: CompiledRobotProgram = {
      version: 1,
      onStart: [
        {
          id: 'if_lr',
          type: 'IF',
          condition: {
            kind: 'COMPARE',
            left: { kind: 'SENSOR_DISTANCE_LEFT' },
            op: 'LT',
            right: { kind: 'SENSOR_DISTANCE_RIGHT' },
          },
          thenBranch: [{ id: 'tr', type: 'TURN_RIGHT', angle: 30 }],
          elseBranch: [{ id: 'tl', type: 'TURN_LEFT', angle: 30 }],
        },
      ],
      onObstacle: [],
      onLowBattery: [],
      variables: [],
      blockCount: 4,
    };

    const interp = new SafeRobotInterpreter(program);
    const out = interp.step(0.05, {
      distancePx: 120,
      distanceLeftPx: 40,
      distanceRightPx: 160,
      obstacleDetected: false,
      touchActivated: false,
      batteryPct: 100,
    });
    expect(out.turnDeltaDeg).toBe(30);
  });

  it('supports battle combat expressions, ability readiness, and tactical ability trigger', () => {
    const program: CompiledRobotProgram = {
      version: 1,
      onStart: [
        {
          id: 'if_battle',
          type: 'IF',
          condition: {
            kind: 'LOGIC',
            op: 'AND',
            left: { kind: 'ABILITY_READY' },
            right: {
              kind: 'COMPARE',
              left: { kind: 'ENEMY_DISTANCE' },
              op: 'LT',
              right: { kind: 'NUMBER', value: 150 },
            },
          },
          thenBranch: [{ id: 'act1', type: 'ACTIVATE_ABILITY' }],
          elseBranch: [{ id: 'fwd1', type: 'MOVE_FORWARD', speed: 75 }],
        },
      ],
      onObstacle: [],
      onLowBattery: [],
      variables: [],
      blockCount: 5,
    };

    const interp = new SafeRobotInterpreter(program);
    const out = interp.step(0.05, {
      distancePx: 100,
      obstacleDetected: true,
      touchActivated: false,
      batteryPct: 90,
      enemyDistancePx: 100,
      enemyAngleDeg: 15,
      selfHpPct: 80,
      arenaCenterDistPx: 40,
      abilityReady: true,
    });
    expect(out.activateAbility).toBe(true);

    expect(resolveRobotAbility('body_heavy', []).type).toBe('kinetic_brace');
    expect(
      resolveRobotAbility('body_basic', [
        { instanceId: 'c1', componentId: 'sensor_camera', slotId: 'slot_top', x: 0, y: 0, rotation: 0 },
      ]).type
    ).toBe('emp_pulse');
    expect(resolveRobotAbility('body_racing', []).type).toBe('overdrive_dash');
  });

  it('resolves hardware-specific weapons and executes Blockly strike & strafe instructions', () => {
    expect(
      resolveRobotWeapon('body_basic', [
        { instanceId: 'w1', componentId: 'add_hydraulic_ram', slotId: 'slot_front', x: 0, y: -64, rotation: 0 },
      ]).type
    ).toBe('piston_ram');
    expect(
      resolveRobotWeapon('body_basic', [
        { instanceId: 'w2', componentId: 'sensor_laser_range', slotId: 'slot_front', x: 0, y: -64, rotation: 0 },
      ]).type
    ).toBe('plasma_laser');
    expect(
      resolveRobotWeapon('body_basic', [
        { instanceId: 'w3', componentId: 'add_nitro_thruster', slotId: 'slot_rear', x: 0, y: 64, rotation: 0 },
      ]).type
    ).toBe('flame_sweep');
    expect(
      resolveRobotWeapon('body_basic', [
        { instanceId: 'w4', componentId: 'weapon_railgun', slotId: 'slot_top', x: 0, y: -12, rotation: 0 },
      ]).type
    ).toBe('railgun_slug');
    expect(
      resolveRobotWeapon('body_basic', [
        { instanceId: 'w5', componentId: 'weapon_missile_pod', slotId: 'slot_top', x: 0, y: -12, rotation: 0 },
      ]).type
    ).toBe('missile_salvo');
    expect(
      resolveRobotWeapon('body_basic', [
        { instanceId: 'w6', componentId: 'weapon_pneumatic_hammer', slotId: 'slot_front', x: 0, y: -64, rotation: 0 },
      ]).type
    ).toBe('seismic_hammer');
    expect(
      resolveRobotWeapon('body_basic', [
        { instanceId: 'w7', componentId: 'weapon_arc_taser', slotId: 'slot_front', x: 0, y: -64, rotation: 0 },
      ]).type
    ).toBe('arc_emitter');
    expect(resolveRobotWeapon('body_basic', []).type).toBe('kinetic_spinner');

    const interp = new SafeRobotInterpreter({
      version: 1,
      onStart: [
        { id: 's1', type: 'STRAFE_LEFT' },
        { id: 's2', type: 'STRIKE' },
      ],
      onObstacle: [],
      onLowBattery: [],
      variables: [],
      blockCount: 2,
    });
    const out = interp.step(0.05, {
      distancePx: 90,
      obstacleDetected: true,
      touchActivated: false,
      batteryPct: 100,
    });
    expect(out.strafe).toBeLessThan(0);
    expect(out.performStrike).toBe(true);
  });

  it('builds valid Blockly workspace JSON from natural language and provides modular snippets', () => {
    const res = buildWorkspaceFromDescription('Circle strafe right, fire within 220px, use ability when hp below 40');
    expect(res.summary).toContain('circle-strafe');
    expect((res.workspaceJson as any).blocks.blocks[0].type).toBe('doombot_when_start');

    expect(STUDIO_SNIPPETS.length).toBeGreaterThanOrEqual(3);
    const atkBlock = STUDIO_SNIPPETS[0].buildBlock(200) as any;
    expect(atkBlock.type).toBe('doombot_if');
    expect(atkBlock.inputs.COND.block.fields.DIST).toBe(180);
  });

  it('supports all expanded weapons, chassis slots, abilities, and passive battle modules', () => {
    const bodies = COMPONENT_CATALOG.filter((c) => c.category === 'body');
    for (const b of bodies) {
      expect(CHASSIS_ATTACHMENT_POINTS[b.id]?.length).toBeGreaterThanOrEqual(6);
    }

    const expectedWeapons: [string, string][] = [
      ['weapon_cryo_beam', 'cryo_beam'],
      ['weapon_scatter_flak', 'scatter_flak'],
      ['weapon_harpoon_winch', 'grapple_harpoon'],
      ['weapon_cluster_mortar', 'cluster_mortar'],
      ['weapon_vulcan_gatling', 'vulcan_burst'],
      ['weapon_sonic_repulsor', 'sonic_repulsor'],
    ];
    for (const [compId, wType] of expectedWeapons) {
      expect(
        resolveRobotWeapon('body_basic', [
          { instanceId: 'x', componentId: compId, slotId: 'slot_front', x: 0, y: -64, rotation: 0 },
        ]).type
      ).toBe(wType);
    }

    expect(resolveRobotAbility('body_brawler', []).type).toBe('kinetic_brace');
    expect(
      resolveRobotAbility('body_orbital', [
        { instanceId: 's', componentId: 'sensor_quantum_lidar', slotId: 'slot_top', x: 0, y: -8, rotation: 0 },
      ]).type
    ).toBe('emp_pulse');
    expect(
      resolveRobotAbility('body_interceptor', [
        { instanceId: 't', componentId: 'add_reactive_thorns', slotId: 'slot_front', x: 0, y: -72, rotation: 0 },
      ]).type
    ).toBe('kinetic_brace');

    const passives = resolveRobotPassives([
      { instanceId: 'p1', componentId: 'add_nano_repair', slotId: 'slot_rear', x: 0, y: 64, rotation: 0 },
      { instanceId: 'p2', componentId: 'add_overclock_core', slotId: 'slot_top', x: 0, y: -12, rotation: 0 },
      { instanceId: 'p3', componentId: 'sensor_ballistic_cpu', slotId: 'slot_front', x: 0, y: -64, rotation: 0 },
      { instanceId: 'p4', componentId: 'add_reactive_thorns', slotId: 'slot_sl', x: -46, y: -34, rotation: 0 },
      { instanceId: 'p5', componentId: 'add_phase_capacitor', slotId: 'slot_sr', x: 46, y: -34, rotation: 0 },
    ]);
    expect(passives.hpRegenPerSec).toBeCloseTo(1.3);
    expect(passives.energyRegenMult).toBeCloseTo(1.35);
    expect(passives.cooldownMult).toBeCloseTo(0.792);
    expect(passives.thornsDamage).toBe(4);
    expect(passives.siphonEnergyPerHit).toBe(5);

    const utilityPassives = resolveRobotPassives([
      { instanceId: 'u1', componentId: 'add_solar_array', slotId: 'slot_top', x: 0, y: 0, rotation: 0 },
      { instanceId: 'u2', componentId: 'add_cooling_fan', slotId: 'slot_rear', x: 0, y: 0, rotation: 0 },
      { instanceId: 'u3', componentId: 'add_gyro_fin', slotId: 'slot_rear', x: 0, y: 0, rotation: 0 },
      { instanceId: 'u4', componentId: 'move_quad_tracks', slotId: 'slot_wl', x: 0, y: 0, rotation: 0 },
      { instanceId: 'u5', componentId: 'move_mecanum', slotId: 'slot_wr', x: 0, y: 0, rotation: 0 },
      { instanceId: 'u6', componentId: 'sensor_thermal', slotId: 'slot_front', x: 0, y: 0, rotation: 0 },
      { instanceId: 'u7', componentId: 'add_plasma_shield', slotId: 'slot_sl', x: 0, y: 0, rotation: 0 },
      { instanceId: 'u8', componentId: 'add_hydraulic_ram', slotId: 'slot_sr', x: 0, y: 0, rotation: 0 },
      { instanceId: 'u9', componentId: 'add_led_bar', slotId: 'slot_top', x: 0, y: 0, rotation: 0 },
      { instanceId: 'u10', componentId: 'move_hydraulic_leg', slotId: 'slot_wl', x: 0, y: 0, rotation: 0 },
      { instanceId: 'u11', componentId: 'sensor_infrared', slotId: 'slot_front', x: 0, y: 0, rotation: 0 },
      { instanceId: 'u12', componentId: 'sensor_laser_range', slotId: 'slot_front', x: 0, y: 0, rotation: 0 },
      { instanceId: 'u13', componentId: 'sensor_radar_dish', slotId: 'slot_top', x: 0, y: 0, rotation: 0 },
      { instanceId: 'u14', componentId: 'add_emp_coil', slotId: 'slot_top', x: 0, y: 0, rotation: 0 },
    ]);
    expect(utilityPassives.solarEnergyPerSec).toBeCloseTo(2.2);
    expect(utilityPassives.burnDecayMult).toBeGreaterThan(1.5);
    expect(utilityPassives.knockbackResist).toBeLessThan(0.6);
    expect(utilityPassives.strafeMult).toBeCloseTo(1.28);
    expect(utilityPassives.critBonusMult).toBeCloseTo(1.15);
    expect(utilityPassives.energyDamageTakenMult).toBeCloseTo(0.85);
    expect(utilityPassives.ramDamageMult).toBeCloseTo(1.18);
    expect(utilityPassives.abilityCostMult).toBeCloseTo(0.8);
    expect(utilityPassives.wallSlamMult).toBeCloseTo(0.6);
    expect(utilityPassives.closeRangeDamageMult).toBeCloseTo(1.15);
    expect(utilityPassives.armorPierceBonus).toBeCloseTo(0.1);
    expect(utilityPassives.weaponRangeMult).toBeCloseTo(1.1);
    expect(utilityPassives.empRadiusMult).toBeCloseTo(1.25);

    // Verify all 6 new weapons execute cleanly in the server-authoritative multiplayer simulation
    for (const [compId] of expectedWeapons) {
      const mkRobot = (id: string) => ({
        id,
        ownerId: id,
        name: id,
        chassisType: 'body_basic',
        components: [{ instanceId: 'w', componentId: compId, slotId: 'slot_front', x: 0, y: -64, rotation: 0 }],
        stats: calculateRobotStats('body_basic', []),
      }) as any;
      const p1 = createMpPlayerState({ connectionId: 'c1', userId: 'u1', username: 'P1', robotId: 'r1', robotName: 'R1' }, mkRobot('r1'), 0);
      const p2 = createMpPlayerState({ connectionId: 'c2', userId: 'u2', username: 'P2', robotId: 'r2', robotName: 'R2' }, mkRobot('r2'), 1);
      const room = createMpRoomState('TEST1', 'last_standing', [p1, p2]);
      room.status = 'running';
      p1.x = 500;
      p1.y = 390;
      p1.angle = 0;
      p2.x = 660;
      p2.y = 390;
      p2.angle = 180;
      const atk = performMpAttack(room, 'u1');
      expect(atk.ok).toBe(true);
      expect(atk.events.length).toBeGreaterThan(0);
      stepMpSimulation(room, 0.05, () => 0.5);
    }
  });
});
