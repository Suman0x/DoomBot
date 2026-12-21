import * as Blockly from 'blockly';
import {
  CompiledRobotProgram,
  RobotCondition,
  RobotExpression,
  RobotInstruction,
} from '@doombot/shared';

let instCounter = 0;
function nextInstId() {
  instCounter += 1;
  return `inst_${instCounter}`;
}

function compileExpression(block: Blockly.Block | null): RobotExpression {
  if (!block) return { kind: 'NUMBER', value: 0 };
  switch (block.type) {
    case 'doombot_number':
      return { kind: 'NUMBER', value: Number(block.getFieldValue('VALUE') ?? 0) };
    case 'doombot_distance':
      return { kind: 'SENSOR_DISTANCE' };
    case 'doombot_distance_left':
      return { kind: 'SENSOR_DISTANCE_LEFT' };
    case 'doombot_distance_right':
      return { kind: 'SENSOR_DISTANCE_RIGHT' };
    case 'doombot_battery_level':
      return { kind: 'SENSOR_BATTERY' };
    case 'doombot_enemy_distance':
      return { kind: 'ENEMY_DISTANCE' };
    case 'doombot_enemy_angle':
      return { kind: 'ENEMY_ANGLE' };
    case 'doombot_self_hp':
      return { kind: 'SELF_HP' };
    case 'doombot_arena_center_dist':
      return { kind: 'ARENA_CENTER_DIST' };
    case 'doombot_get_var':
      return { kind: 'VAR', name: String(block.getFieldValue('VAR') || 'counter') };
    default:
      return { kind: 'NUMBER', value: 0 };
  }
}

function compileCondition(block: Blockly.Block | null): RobotCondition {
  if (!block) return { kind: 'OBSTACLE_DETECTED' };
  switch (block.type) {
    case 'doombot_obstacle_detected':
      return { kind: 'OBSTACLE_DETECTED' };
    case 'doombot_touch_activated':
      return { kind: 'TOUCH_ACTIVATED' };
    case 'doombot_ability_ready':
      return { kind: 'ABILITY_READY' };
    case 'doombot_enemy_within':
      return {
        kind: 'ENEMY_WITHIN',
        distancePx: Math.max(20, Number(block.getFieldValue('DIST') ?? 180)),
      };
    case 'doombot_hp_below':
      return {
        kind: 'HP_BELOW',
        pct: Math.min(99, Math.max(1, Number(block.getFieldValue('PCT') ?? 45))),
      };
    case 'doombot_compare': {
      const op = (block.getFieldValue('OP') || 'LT') as 'EQ' | 'NEQ' | 'LT' | 'LTE' | 'GT' | 'GTE';
      return {
        kind: 'COMPARE',
        left: compileExpression(block.getInputTargetBlock('A')),
        op,
        right: compileExpression(block.getInputTargetBlock('B')),
      };
    }
    case 'doombot_logic_op': {
      const op = (block.getFieldValue('OP') || 'AND') as 'AND' | 'OR';
      return {
        kind: 'LOGIC',
        op,
        left: compileCondition(block.getInputTargetBlock('A')),
        right: compileCondition(block.getInputTargetBlock('B')),
      };
    }
    default:
      return { kind: 'OBSTACLE_DETECTED' };
  }
}

function compileStatementChain(startBlock: Blockly.Block | null, variables: Set<string>): RobotInstruction[] {
  const instructions: RobotInstruction[] = [];
  let cur: Blockly.Block | null = startBlock;

  while (cur) {
    const blockId = cur.id;
    switch (cur.type) {
      case 'doombot_move_forward':
        instructions.push({
          id: nextInstId(),
          blockId,
          type: 'MOVE_FORWARD',
          speed: Number(cur.getFieldValue('SPEED') ?? 80),
        });
        break;
      case 'doombot_move_backward':
        instructions.push({
          id: nextInstId(),
          blockId,
          type: 'MOVE_BACKWARD',
          speed: Number(cur.getFieldValue('SPEED') ?? 60),
        });
        break;
      case 'doombot_turn_left':
        instructions.push({
          id: nextInstId(),
          blockId,
          type: 'TURN_LEFT',
          angle: Number(cur.getFieldValue('ANGLE') ?? 45),
        });
        break;
      case 'doombot_turn_right':
        instructions.push({
          id: nextInstId(),
          blockId,
          type: 'TURN_RIGHT',
          angle: Number(cur.getFieldValue('ANGLE') ?? 45),
        });
        break;
      case 'doombot_stop':
        instructions.push({ id: nextInstId(), blockId, type: 'STOP' });
        break;
      case 'doombot_set_speed':
        instructions.push({
          id: nextInstId(),
          blockId,
          type: 'SET_MOTOR_SPEED',
          speed: Number(cur.getFieldValue('SPEED') ?? 85),
        });
        break;
      case 'doombot_activate_ability':
        instructions.push({
          id: nextInstId(),
          blockId,
          type: 'ACTIVATE_ABILITY',
        });
        break;
      case 'doombot_strike':
        instructions.push({ id: nextInstId(), blockId, type: 'STRIKE' });
        break;
      case 'doombot_strafe_left':
        instructions.push({ id: nextInstId(), blockId, type: 'STRAFE_LEFT' });
        break;
      case 'doombot_strafe_right':
        instructions.push({ id: nextInstId(), blockId, type: 'STRAFE_RIGHT' });
        break;
      case 'doombot_face_enemy':
        instructions.push({ id: nextInstId(), blockId, type: 'FACE_ENEMY' });
        break;
      case 'doombot_chase_enemy':
        instructions.push({
          id: nextInstId(),
          blockId,
          type: 'CHASE_ENEMY',
          speed: Number(cur.getFieldValue('SPEED') ?? 90),
        });
        break;
      case 'doombot_orbit_enemy':
        instructions.push({
          id: nextInstId(),
          blockId,
          type: 'ORBIT_ENEMY',
          direction: cur.getFieldValue('DIR') === 'LEFT' ? 'LEFT' : 'RIGHT',
        });
        break;
      case 'doombot_hold_center':
        instructions.push({ id: nextInstId(), blockId, type: 'HOLD_CENTER' });
        break;
      case 'doombot_retreat_enemy':
        instructions.push({ id: nextInstId(), blockId, type: 'RETREAT_FROM_ENEMY' });
        break;
      case 'doombot_wait':
        instructions.push({
          id: nextInstId(),
          blockId,
          type: 'WAIT',
          seconds: Math.max(0.05, Number(cur.getFieldValue('SECONDS') ?? 0.5)),
        });
        break;
      case 'doombot_if':
        instructions.push({
          id: nextInstId(),
          blockId,
          type: 'IF',
          condition: compileCondition(cur.getInputTargetBlock('COND')),
          thenBranch: compileStatementChain(cur.getInputTargetBlock('THEN'), variables),
        });
        break;
      case 'doombot_if_else':
        instructions.push({
          id: nextInstId(),
          blockId,
          type: 'IF',
          condition: compileCondition(cur.getInputTargetBlock('COND')),
          thenBranch: compileStatementChain(cur.getInputTargetBlock('THEN'), variables),
          elseBranch: compileStatementChain(cur.getInputTargetBlock('ELSE'), variables),
        });
        break;
      case 'doombot_repeat':
        instructions.push({
          id: nextInstId(),
          blockId,
          type: 'REPEAT',
          count: Math.max(1, Math.min(200, Number(cur.getFieldValue('COUNT') ?? 4))),
          body: compileStatementChain(cur.getInputTargetBlock('DO'), variables),
        });
        break;
      case 'doombot_forever':
        instructions.push({
          id: nextInstId(),
          blockId,
          type: 'FOREVER',
          body: compileStatementChain(cur.getInputTargetBlock('DO'), variables),
        });
        break;
      case 'doombot_set_var': {
        const name = String(cur.getFieldValue('VAR') || 'counter');
        variables.add(name);
        instructions.push({
          id: nextInstId(),
          blockId,
          type: 'SET_VAR',
          name,
          value: compileExpression(cur.getInputTargetBlock('VALUE')),
        });
        break;
      }
      case 'doombot_change_var': {
        const name = String(cur.getFieldValue('VAR') || 'counter');
        variables.add(name);
        instructions.push({
          id: nextInstId(),
          blockId,
          type: 'CHANGE_VAR',
          name,
          delta: compileExpression(cur.getInputTargetBlock('DELTA')),
        });
        break;
      }
      default:
        break;
    }
    cur = cur.getNextBlock();
  }
  return instructions;
}

function hasForeverLoop(list: RobotInstruction[]): boolean {
  for (const inst of list) {
    if (inst.type === 'FOREVER') return true;
  }
  return false;
}

function findMaxEnemyWithinDist(list: RobotInstruction[]): number {
  let maxDist = 0;
  for (const inst of list) {
    if (inst.type === 'FOREVER' || inst.type === 'REPEAT') {
      maxDist = Math.max(maxDist, findMaxEnemyWithinDist(inst.body));
    } else if (inst.type === 'IF') {
      if (inst.condition.kind === 'ENEMY_WITHIN') maxDist = Math.max(maxDist, inst.condition.distancePx);
      maxDist = Math.max(maxDist, findMaxEnemyWithinDist(inst.thenBranch));
      if (inst.elseBranch) maxDist = Math.max(maxDist, findMaxEnemyWithinDist(inst.elseBranch));
    }
  }
  return maxDist;
}

const EVENT_HAT_TYPES = new Set(['doombot_when_start', 'doombot_when_obstacle', 'doombot_when_low_battery']);

export function compileBlocklyWorkspace(
  workspace: Blockly.WorkspaceSvg,
  opts?: { weaponRangePx?: number }
): {
  compiled: CompiledRobotProgram;
  errors: string[];
  warnings: string[];
  orphanCount: number;
} {
  const topBlocks = workspace.getTopBlocks(true);
  const variables = new Set<string>();
  const errors: string[] = [];
  const warnings: string[] = [];
  let orphanCount = 0;

  let onStart: RobotInstruction[] = [];
  let onObstacle: RobotInstruction[] = [];
  let onLowBattery: RobotInstruction[] = [];

  for (const top of topBlocks) {
    if (top.type === 'doombot_when_start') {
      onStart = onStart.concat(compileStatementChain(top.getNextBlock(), variables));
    } else if (top.type === 'doombot_when_obstacle') {
      onObstacle = onObstacle.concat(compileStatementChain(top.getNextBlock(), variables));
    } else if (top.type === 'doombot_when_low_battery') {
      onLowBattery = onLowBattery.concat(compileStatementChain(top.getNextBlock(), variables));
    } else if (EVENT_HAT_TYPES.has(top.type) === false) {
      orphanCount += 1;
    }
  }

  if (onStart.length === 0 && onObstacle.length === 0 && onLowBattery.length === 0) {
    errors.push('Add a "when simulation starts" event block with movement instructions.');
  }

  if (orphanCount > 0) {
    warnings.push(`${orphanCount} floating block stack${orphanCount > 1 ? 's' : ''} won't run — snap inside "when simulation starts".`);
  }
  if (onStart.length > 0 && !hasForeverLoop(onStart)) {
    warnings.push('No "repeat forever" loop in "when starts" — your bot will run once and stop.');
  }
  if (opts?.weaponRangePx) {
    const maxCondDist = findMaxEnemyWithinDist(onStart);
    if (maxCondDist > opts.weaponRangePx + 45) {
      warnings.push(`Attack distance (${maxCondDist}px) exceeds equipped weapon range (${opts.weaponRangePx}px).`);
    }
  }

  return {
    compiled: {
      version: 1,
      onStart,
      onObstacle,
      onLowBattery,
      variables: Array.from(variables),
      blockCount: workspace.getAllBlocks(false).length,
    },
    errors,
    warnings,
    orphanCount,
  };
}
