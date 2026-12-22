import {
  CompiledRobotProgram,
  RobotCondition,
  RobotExpression,
  RobotInstruction,
} from '@doombot/shared';

function sanitizeIdentifier(name: string): string {
  const cleaned = String(name || 'counter').replace(/[^a-zA-Z0-9_$]/g, '_');
  if (!cleaned) return 'counter';
  return /^[0-9]/.test(cleaned) ? `_${cleaned}` : cleaned;
}

function sanitizeComment(text: string): string {
  return String(text || 'DoomBot').replace(/[\r\n]+/g, ' ').replace(/\*\//g, '* /').trim();
}

function fmtExpr(expr: RobotExpression): string {
  switch (expr.kind) {
    case 'NUMBER':
      return String(expr.value);
    case 'VAR':
      return sanitizeIdentifier(expr.name);
    case 'SENSOR_DISTANCE':
      return 'frontDistancePx';
    case 'SENSOR_DISTANCE_LEFT':
      return 'leftDistancePx';
    case 'SENSOR_DISTANCE_RIGHT':
      return 'rightDistancePx';
    case 'SENSOR_BATTERY':
      return 'batteryPct';
    case 'SENSOR_LIGHT':
      return 'lightLevel';
    case 'ENEMY_DISTANCE':
      return 'enemyDistancePx';
    case 'ENEMY_ANGLE':
      return 'enemyAngleDeg';
    case 'SELF_HP':
      return 'myHpPct';
    case 'ARENA_CENTER_DIST':
      return 'centerDistPx';
    case 'ZONE_DISTANCE':
      return 'zoneDistPx';
  }
}

function fmtCond(cond: RobotCondition): string {
  switch (cond.kind) {
    case 'OBSTACLE_DETECTED':
      return 'obstacleDetected()';
    case 'TOUCH_ACTIVATED':
      return 'bumperPressed()';
    case 'ABILITY_READY':
      return 'abilityReady()';
    case 'ENEMY_WITHIN':
      return `enemyWithin(${cond.distancePx} /* px */)`;
    case 'HP_BELOW':
      return `myHpBelow(${cond.pct} /* % */)`;
    case 'COMPARE': {
      const opMap = { EQ: '===', NEQ: '!==', LT: '<', LTE: '<=', GT: '>', GTE: '>=' };
      return `${fmtExpr(cond.left)} ${opMap[cond.op]} ${fmtExpr(cond.right)}`;
    }
    case 'LOGIC':
      return `(${fmtCond(cond.left)} ${cond.op === 'AND' ? '&&' : '||'} ${fmtCond(cond.right)})`;
    case 'NOT':
      return `!(${fmtCond(cond.operand)})`;
  }
}

function fmtInstructions(list: RobotInstruction[], indent = 2): string[] {
  const pad = ' '.repeat(indent);
  const out: string[] = [];

  for (const inst of list) {
    switch (inst.type) {
      case 'MOVE_FORWARD':
        out.push(`${pad}moveForward(${inst.speed ?? 80});`);
        break;
      case 'MOVE_BACKWARD':
        out.push(`${pad}moveBackward(${inst.speed ?? 60});`);
        break;
      case 'TURN_LEFT':
        out.push(`${pad}turnLeft(${inst.angle ?? 45});`);
        break;
      case 'TURN_RIGHT':
        out.push(`${pad}turnRight(${inst.angle ?? 45});`);
        break;
      case 'STOP':
        out.push(`${pad}stopMotors();`);
        break;
      case 'SET_MOTOR_SPEED':
        out.push(`${pad}setSpeedCap(${inst.speed});`);
        break;
      case 'WAIT':
        out.push(`${pad}wait(${inst.seconds});`);
        break;
      case 'ACTIVATE_ABILITY':
        out.push(`${pad}activateAbility();`);
        break;
      case 'STRIKE':
        out.push(`${pad}firePrimaryWeapon();`);
        break;
      case 'STRAFE_LEFT':
        out.push(`${pad}strafeLeft();`);
        break;
      case 'STRAFE_RIGHT':
        out.push(`${pad}strafeRight();`);
        break;
      case 'FACE_ENEMY':
        out.push(`${pad}aimAndFaceEnemy();`);
        break;
      case 'CHASE_ENEMY':
        out.push(`${pad}chaseEnemy(${inst.speed ?? 90});`);
        break;
      case 'ORBIT_ENEMY':
        out.push(`${pad}circleStrafeEnemy('${inst.direction}');`);
        break;
      case 'HOLD_CENTER':
        out.push(`${pad}holdArenaCenter();`);
        break;
      case 'RETREAT_FROM_ENEMY':
        out.push(`${pad}evadeEnemy();`);
        break;
      case 'SET_VAR':
        out.push(`${pad}${sanitizeIdentifier(inst.name)} = ${fmtExpr(inst.value)};`);
        break;
      case 'CHANGE_VAR':
        out.push(`${pad}${sanitizeIdentifier(inst.name)} += ${fmtExpr(inst.delta)};`);
        break;
      case 'REPEAT':
        out.push(`${pad}for (let i = 0; i < ${inst.count}; i++) {`);
        out.push(...fmtInstructions(inst.body, indent + 2));
        out.push(`${pad}}`);
        break;
      case 'FOREVER':
        out.push(`${pad}while (running) {`);
        out.push(...fmtInstructions(inst.body, indent + 2));
        out.push(`${pad}}`);
        break;
      case 'IF':
        out.push(`${pad}if (${fmtCond(inst.condition)}) {`);
        out.push(...fmtInstructions(inst.thenBranch, indent + 2));
        if (inst.elseBranch && inst.elseBranch.length > 0) {
          out.push(`${pad}} else {`);
          out.push(...fmtInstructions(inst.elseBranch, indent + 2));
        }
        out.push(`${pad}}`);
        break;
    }
  }
  return out;
}

/**
 * Generates clean readable TypeScript-like control code from compiled Blockly AST.
 */
export function generateReadableCode(program: CompiledRobotProgram, robotName = 'DoomBot'): string {
  const lines: string[] = [`// Auto-compiled AI logic for ${sanitizeComment(robotName)}`];

  if (program.variables.length > 0) {
    const safeVars = Array.from(new Set(program.variables.map(sanitizeIdentifier)));
    lines.push(`let ${safeVars.map((v) => `${v} = 0`).join(', ')};`);
    lines.push('');
  }

  if (program.onStart.length > 0) {
    lines.push('onStart(() => {');
    lines.push(...fmtInstructions(program.onStart, 2));
    lines.push('});');
  }

  if (program.onObstacle.length > 0) {
    lines.push('');
    lines.push('onObstacle(() => {');
    lines.push(...fmtInstructions(program.onObstacle, 2));
    lines.push('});');
  }

  if (program.onLowBattery.length > 0) {
    lines.push('');
    lines.push('onLowBattery(() => {');
    lines.push(...fmtInstructions(program.onLowBattery, 2));
    lines.push('});');
  }

  if (lines.length === 1) {
    lines.push('// Snap blocks under "when simulation starts" to generate logic.');
  }

  return lines.join('\n');
}
