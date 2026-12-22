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

const MAX_COMPILE_DEPTH = 32;

function clampFinite(raw: unknown, fallback: number, min: number, max: number): number {
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function compileExpression(block: Blockly.Block | null, variables: Set<string>): RobotExpression {
  if (!block) return { kind: 'NUMBER', value: 0 };
  switch (block.type) {
    case 'doombot_number':
      return { kind: 'NUMBER', value: clampFinite(block.getFieldValue('VALUE'), 0, -100000, 100000) };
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
    case 'doombot_get_var': {
      const name = String(block.getFieldValue('VAR') || 'counter');
      variables.add(name);
      return { kind: 'VAR', name };
    }
    default:
      return { kind: 'NUMBER', value: 0 };
  }
}

function compileCondition(block: Blockly.Block | null, variables: Set<string>, depth = 0): RobotCondition {
  if (!block || depth > MAX_COMPILE_DEPTH) return { kind: 'OBSTACLE_DETECTED' };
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
        distancePx: clampFinite(block.getFieldValue('DIST'), 180, 20, 1500),
      };
    case 'doombot_hp_below':
      return {
        kind: 'HP_BELOW',
        pct: clampFinite(block.getFieldValue('PCT'), 45, 1, 99),
      };
    case 'doombot_compare': {
      const op = (block.getFieldValue('OP') || 'LT') as 'EQ' | 'NEQ' | 'LT' | 'LTE' | 'GT' | 'GTE';
      return {
        kind: 'COMPARE',
        left: compileExpression(block.getInputTargetBlock('A'), variables),
        op,
        right: compileExpression(block.getInputTargetBlock('B'), variables),
      };
    }
    case 'doombot_logic_op': {
      const op = (block.getFieldValue('OP') || 'AND') as 'AND' | 'OR';
      return {
        kind: 'LOGIC',
        op,
        left: compileCondition(block.getInputTargetBlock('A'), variables, depth + 1),
        right: compileCondition(block.getInputTargetBlock('B'), variables, depth + 1),
      };
    }
    default:
      return { kind: 'OBSTACLE_DETECTED' };
  }
}

function compileStatementChain(
  startBlock: Blockly.Block | null,
  variables: Set<string>,
  depth = 0,
  visited = new Set<string>()
): RobotInstruction[] {
  if (depth > MAX_COMPILE_DEPTH) return [];
  const instructions: RobotInstruction[] = [];
  let cur: Blockly.Block | null = startBlock;

  while (cur) {
    if (visited.has(cur.id)) break;
    visited.add(cur.id);
    const blockId = cur.id;
    switch (cur.type) {
      case 'doombot_move_forward':
        instructions.push({
          id: nextInstId(),
          blockId,
          type: 'MOVE_FORWARD',
          speed: clampFinite(cur.getFieldValue('SPEED'), 80, 0, 100),
        });
        break;
      case 'doombot_move_backward':
        instructions.push({
          id: nextInstId(),
          blockId,
          type: 'MOVE_BACKWARD',
          speed: clampFinite(cur.getFieldValue('SPEED'), 60, 0, 100),
        });
        break;
      case 'doombot_turn_left':
        instructions.push({
          id: nextInstId(),
          blockId,
          type: 'TURN_LEFT',
          angle: clampFinite(cur.getFieldValue('ANGLE'), 45, 0, 360),
        });
        break;
      case 'doombot_turn_right':
        instructions.push({
          id: nextInstId(),
          blockId,
          type: 'TURN_RIGHT',
          angle: clampFinite(cur.getFieldValue('ANGLE'), 45, 0, 360),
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
          speed: clampFinite(cur.getFieldValue('SPEED'), 85, 0, 100),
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
          speed: clampFinite(cur.getFieldValue('SPEED'), 90, 0, 100),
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
          seconds: clampFinite(cur.getFieldValue('SECONDS'), 0.5, 0.05, 30),
        });
        break;
      case 'doombot_if':
        instructions.push({
          id: nextInstId(),
          blockId,
          type: 'IF',
          condition: compileCondition(cur.getInputTargetBlock('COND'), variables, depth + 1),
          thenBranch: compileStatementChain(cur.getInputTargetBlock('THEN'), variables, depth + 1, visited),
        });
        break;
      case 'doombot_if_else':
        instructions.push({
          id: nextInstId(),
          blockId,
          type: 'IF',
          condition: compileCondition(cur.getInputTargetBlock('COND'), variables, depth + 1),
          thenBranch: compileStatementChain(cur.getInputTargetBlock('THEN'), variables, depth + 1, visited),
          elseBranch: compileStatementChain(cur.getInputTargetBlock('ELSE'), variables, depth + 1, visited),
        });
        break;
      case 'doombot_repeat':
        instructions.push({
          id: nextInstId(),
          blockId,
          type: 'REPEAT',
          count: Math.round(clampFinite(cur.getFieldValue('COUNT'), 4, 1, 200)),
          body: compileStatementChain(cur.getInputTargetBlock('DO'), variables, depth + 1, visited),
        });
        break;
      case 'doombot_forever':
        instructions.push({
          id: nextInstId(),
          blockId,
          type: 'FOREVER',
          body: compileStatementChain(cur.getInputTargetBlock('DO'), variables, depth + 1, visited),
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
          value: compileExpression(cur.getInputTargetBlock('VALUE'), variables),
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
          delta: compileExpression(cur.getInputTargetBlock('DELTA'), variables),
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
    if (inst.type === 'REPEAT' && hasForeverLoop(inst.body)) return true;
    if (inst.type === 'IF') {
      if (hasForeverLoop(inst.thenBranch)) return true;
      if (inst.elseBranch && hasForeverLoop(inst.elseBranch)) return true;
    }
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
