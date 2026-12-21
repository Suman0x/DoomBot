import { describe, it, expect } from 'vitest';
import { calculateRobotStats, CompiledRobotProgram, resolveRobotAbility, resolveRobotWeapon } from '@doombot/shared';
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
});
