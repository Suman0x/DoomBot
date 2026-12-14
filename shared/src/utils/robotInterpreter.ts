import {
  CompiledRobotProgram,
  RobotCondition,
  RobotExpression,
  RobotInstruction,
} from '../types';

export interface SensorSnapshot {
  distancePx: number;
  distanceLeftPx?: number;
  distanceRightPx?: number;
  obstacleDetected: boolean;
  touchActivated: boolean;
  batteryPct: number;
  enemyDistancePx?: number;
  enemyAngleDeg?: number; // -180 to 180 relative to bot facing
  selfHpPct?: number;
  arenaCenterDistPx?: number;
  zoneDistancePx?: number;
  abilityReady?: boolean;
}

export interface InterpreterOutput {
  throttle: number; // -1 to 1
  strafe: number; // -1 to 1
  turnDeltaDeg: number; // immediate angular change or turn rate
  speedCapPct: number; // 10 to 100
  activateAbility?: boolean;
  performStrike?: boolean;
  activeBlockId?: string;
  logs: string[];
  finished: boolean;
}

interface ExecFrame {
  list: RobotInstruction[];
  index: number;
  kind: 'seq' | 'repeat' | 'forever';
  remaining?: number;
}

export class SafeRobotInterpreter {
  private program: CompiledRobotProgram;
  private stack: ExecFrame[] = [];
  private variables: Record<string, number> = {};
  private waitRemainingSec = 0;
  private speedCapPct = 100;
  private activeThrottle = 0;
  private activeBlockId: string | undefined;
  private logs: string[] = [];
  private lowBatteryFired = false;
  private obstacleCooldownSec = 0;
  private finished = false;

  constructor(program: CompiledRobotProgram) {
    this.program = program;
    this.reset();
  }

  reset() {
    this.stack =
      this.program.onStart.length > 0
        ? [{ list: this.program.onStart, index: 0, kind: 'seq' }]
        : [];
    this.variables = {};
    for (const v of this.program.variables || []) {
      this.variables[v] = 0;
    }
    this.waitRemainingSec = 0;
    this.speedCapPct = 100;
    this.activeThrottle = 0;
    this.activeBlockId = undefined;
    this.logs = ['Interpreter initialized.'];
    this.lowBatteryFired = false;
    this.obstacleCooldownSec = 0;
    this.finished = this.stack.length === 0;
  }

  getVariables() {
    return { ...this.variables };
  }

  getLogs() {
    return [...this.logs];
  }

  private pushLog(msg: string) {
    this.logs.push(msg);
    if (this.logs.length > 60) this.logs.shift();
  }

  private evalExpr(expr: RobotExpression, sensors: SensorSnapshot): number {
    switch (expr.kind) {
      case 'NUMBER':
        return expr.value;
      case 'VAR':
        return this.variables[expr.name] ?? 0;
      case 'SENSOR_DISTANCE':
        return Math.round(sensors.distancePx);
      case 'SENSOR_DISTANCE_LEFT':
        return Math.round(sensors.distanceLeftPx ?? sensors.distancePx);
      case 'SENSOR_DISTANCE_RIGHT':
        return Math.round(sensors.distanceRightPx ?? sensors.distancePx);
      case 'SENSOR_BATTERY':
        return Math.round(sensors.batteryPct);
      case 'SENSOR_LIGHT':
        return 100;
      case 'ENEMY_DISTANCE':
        return Math.round(sensors.enemyDistancePx ?? sensors.distancePx);
      case 'ENEMY_ANGLE':
        return Math.round(sensors.enemyAngleDeg ?? 0);
      case 'SELF_HP':
        return Math.round(sensors.selfHpPct ?? 100);
      case 'ARENA_CENTER_DIST':
        return Math.round(sensors.arenaCenterDistPx ?? 0);
      case 'ZONE_DISTANCE':
        return Math.round(sensors.zoneDistancePx ?? 0);
    }
  }

  private evalCond(cond: RobotCondition, sensors: SensorSnapshot): boolean {
    switch (cond.kind) {
      case 'OBSTACLE_DETECTED':
        return sensors.obstacleDetected;
      case 'TOUCH_ACTIVATED':
        return sensors.touchActivated;
      case 'ABILITY_READY':
        return Boolean(sensors.abilityReady);
      case 'ENEMY_WITHIN':
        return (sensors.enemyDistancePx ?? sensors.distancePx) <= cond.distancePx;
      case 'HP_BELOW':
        return (sensors.selfHpPct ?? 100) < cond.pct;
      case 'COMPARE': {
        const l = this.evalExpr(cond.left, sensors);
        const r = this.evalExpr(cond.right, sensors);
        switch (cond.op) {
          case 'EQ':
            return l === r;
          case 'NEQ':
            return l !== r;
          case 'LT':
            return l < r;
          case 'LTE':
            return l <= r;
          case 'GT':
            return l > r;
          case 'GTE':
            return l >= r;
        }
      }
      case 'LOGIC':
        return cond.op === 'AND'
          ? this.evalCond(cond.left, sensors) && this.evalCond(cond.right, sensors)
          : this.evalCond(cond.left, sensors) || this.evalCond(cond.right, sensors);
      case 'NOT':
        return !this.evalCond(cond.operand, sensors);
    }
  }

  step(dtSec: number, sensors: SensorSnapshot, maxStepsPerTick = 12): InterpreterOutput {
    if (this.obstacleCooldownSec > 0) {
      this.obstacleCooldownSec = Math.max(0, this.obstacleCooldownSec - dtSec);
    }

    if (!this.lowBatteryFired && sensors.batteryPct < 25 && this.program.onLowBattery?.length > 0) {
      this.lowBatteryFired = true;
      this.pushLog('EVENT: Battery < 25% triggered.');
      this.stack.push({ list: this.program.onLowBattery, index: 0, kind: 'seq' });
    }

    if (
      sensors.obstacleDetected &&
      this.obstacleCooldownSec <= 0 &&
      this.program.onObstacle?.length > 0
    ) {
      this.obstacleCooldownSec = 0.7;
      this.pushLog('EVENT: Obstacle interrupt triggered.');
      this.stack.push({ list: this.program.onObstacle, index: 0, kind: 'seq' });
    }

    let turnDeltaDeg = 0;
    let strafe = 0;
    let activateAbility = false;
    let performStrike = false;

    if (this.waitRemainingSec > 0) {
      this.waitRemainingSec = Math.max(0, this.waitRemainingSec - dtSec);
      return {
        throttle: this.activeThrottle,
        strafe: 0,
        turnDeltaDeg: 0,
        speedCapPct: this.speedCapPct,
        activateAbility: false,
        performStrike: false,
        activeBlockId: this.activeBlockId,
        logs: [],
        finished: false,
      };
    }

    const newLogs: string[] = [];
    let steps = 0;

    while (this.stack.length > 0 && steps < maxStepsPerTick) {
      steps += 1;
      const top = this.stack[this.stack.length - 1];
      if (top.index >= top.list.length) {
        if (top.kind === 'forever') {
          top.index = 0;
          break;
        } else if (top.kind === 'repeat' && (top.remaining ?? 0) > 1) {
          top.remaining = (top.remaining ?? 1) - 1;
          top.index = 0;
          break;
        } else {
          this.stack.pop();
          continue;
        }
      }

      const inst = top.list[top.index];
      top.index += 1;
      this.activeBlockId = inst.blockId;

      switch (inst.type) {
        case 'MOVE_FORWARD':
          this.activeThrottle = Math.min(1, Math.max(0.1, (inst.speed ?? 80) / 100));
          break;
        case 'MOVE_BACKWARD':
          this.activeThrottle = -Math.min(1, Math.max(0.1, (inst.speed ?? 60) / 100));
          break;
        case 'TURN_LEFT':
          turnDeltaDeg -= inst.angle ?? 45;
          break;
        case 'TURN_RIGHT':
          turnDeltaDeg += inst.angle ?? 45;
          break;
        case 'STOP':
          this.activeThrottle = 0;
          newLogs.push('STOP motors');
          this.pushLog('STOP motors');
          break;
        case 'SET_MOTOR_SPEED':
          this.speedCapPct = Math.min(100, Math.max(10, inst.speed));
          break;
        case 'ACTIVATE_ABILITY':
          activateAbility = true;
          newLogs.push('Tactical ability triggered');
          this.pushLog('Tactical ability triggered');
          break;
        case 'STRIKE':
          performStrike = true;
          newLogs.push('Primary weapon strike');
          this.pushLog('Primary weapon strike');
          break;
        case 'STRAFE_LEFT':
          strafe = -0.75;
          break;
        case 'STRAFE_RIGHT':
          strafe = 0.75;
          break;
        case 'FACE_ENEMY': {
          const ang = sensors.enemyAngleDeg ?? 0;
          const stepRate = Math.max(0.016, dtSec);
          turnDeltaDeg += Math.sign(ang) * Math.min(Math.abs(ang), 240 * stepRate);
          break;
        }
        case 'CHASE_ENEMY': {
          const ang = sensors.enemyAngleDeg ?? 0;
          const stepRate = Math.max(0.016, dtSec);
          turnDeltaDeg += Math.sign(ang) * Math.min(Math.abs(ang), 200 * stepRate);
          this.activeThrottle = Math.min(1, Math.max(0.2, (inst.speed ?? 90) / 100));
          break;
        }
        case 'ORBIT_ENEMY': {
          const ang = sensors.enemyAngleDeg ?? 0;
          const dist = sensors.enemyDistancePx ?? sensors.distancePx;
          const stepRate = Math.max(0.016, dtSec);
          turnDeltaDeg += Math.sign(ang) * Math.min(Math.abs(ang), 210 * stepRate);
          strafe = inst.direction === 'LEFT' ? -0.85 : 0.85;
          this.activeThrottle = dist > 190 ? 0.52 : dist < 110 ? -0.35 : 0.14;
          break;
        }
        case 'HOLD_CENTER': {
          const centerDist = sensors.arenaCenterDistPx ?? 0;
          const stepRate = Math.max(0.016, dtSec);
          if (centerDist > 45) {
            this.activeThrottle = 0.78;
            if (sensors.obstacleDetected) {
              const dl = sensors.distanceLeftPx ?? 100;
              const dr = sensors.distanceRightPx ?? 100;
              turnDeltaDeg += (dl > dr ? -1 : 1) * 140 * stepRate;
            }
          } else {
            this.activeThrottle = 0.15;
            turnDeltaDeg += 45 * stepRate;
          }
          break;
        }
        case 'RETREAT_FROM_ENEMY': {
          const ang = sensors.enemyAngleDeg ?? 0;
          const stepRate = Math.max(0.016, dtSec);
          turnDeltaDeg += Math.sign(ang) * Math.min(Math.abs(ang), 140 * stepRate);
          this.activeThrottle = -0.85;
          strafe = ang >= 0 ? -0.4 : 0.4;
          break;
        }
        case 'WAIT':
          this.waitRemainingSec = inst.seconds;
          steps = maxStepsPerTick;
          break;
        case 'SET_VAR':
          this.variables[inst.name] = this.evalExpr(inst.value, sensors);
          break;
        case 'CHANGE_VAR':
          this.variables[inst.name] =
            (this.variables[inst.name] ?? 0) + this.evalExpr(inst.delta, sensors);
          break;
        case 'IF': {
          const ok = this.evalCond(inst.condition, sensors);
          const branch = ok ? inst.thenBranch : inst.elseBranch;
          if (branch && branch.length > 0) {
            this.stack.push({ list: branch, index: 0, kind: 'seq' });
          }
          break;
        }
        case 'REPEAT':
          if (inst.body.length > 0) {
            this.stack.push({
              list: inst.body,
              index: 0,
              kind: 'repeat',
              remaining: inst.count,
            });
          }
          break;
        case 'FOREVER':
          if (inst.body.length > 0) {
            this.stack.push({ list: inst.body, index: 0, kind: 'forever' });
          }
          break;
      }
    }

    if (this.stack.length === 0 && !this.finished) {
      this.finished = true;
      this.pushLog('Program execution completed.');
      newLogs.push('Program execution completed.');
    }

    return {
      throttle: this.activeThrottle,
      strafe,
      turnDeltaDeg,
      speedCapPct: this.speedCapPct,
      activateAbility,
      performStrike,
      activeBlockId: this.activeBlockId,
      logs: newLogs,
      finished: this.finished,
    };
  }
}
