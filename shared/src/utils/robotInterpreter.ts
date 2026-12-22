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
  arenaCenterAngleDeg?: number; // -180 to 180 relative to bot facing
  arenaCenterX?: number;
  arenaCenterY?: number;
  selfX?: number;
  selfY?: number;
  selfAngleDeg?: number;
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
  isObstacle?: boolean;
}

const MAX_STACK_DEPTH = 32;
const MAX_EVAL_DEPTH = 24;
const MAX_VARIABLES = 64;
const MAX_VAR_NAME_LEN = 64;

function clampFinite(value: unknown, fallback: number, min: number, max: number): number {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function normalizeAngle180(deg: number): number {
  let d = deg % 360;
  if (d > 180) d -= 360;
  if (d < -180) d += 360;
  return d;
}

export class SafeRobotInterpreter {
  private program: CompiledRobotProgram;
  private stack: ExecFrame[] = [];
  private variables: Map<string, number> = new Map();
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
    const onStart = Array.isArray(this.program?.onStart) ? this.program.onStart : [];
    this.stack =
      onStart.length > 0
        ? [{ list: onStart, index: 0, kind: 'seq' }]
        : [];
    this.variables = new Map();
    const declaredVars = Array.isArray(this.program?.variables) ? this.program.variables : [];
    for (const v of declaredVars) {
      if (typeof v === 'string' && v.length > 0 && v.length <= MAX_VAR_NAME_LEN && this.variables.size < MAX_VARIABLES) {
        this.variables.set(v, 0);
      }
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

  getVariables(): Record<string, number> {
    const out: Record<string, number> = Object.create(null);
    for (const [k, v] of this.variables.entries()) {
      out[k] = v;
    }
    return out;
  }

  getLogs() {
    return [...this.logs];
  }

  private pushLog(msg: string) {
    this.logs.push(msg);
    if (this.logs.length > 60) this.logs.shift();
  }

  private setVar(name: string, value: number) {
    if (typeof name !== 'string' || name.length === 0 || name.length > MAX_VAR_NAME_LEN) return;
    if (!this.variables.has(name) && this.variables.size >= MAX_VARIABLES) return;
    this.variables.set(name, Number.isFinite(value) ? value : 0);
  }

  private evalExpr(expr: RobotExpression | undefined, sensors: SensorSnapshot, depth = 0): number {
    if (!expr || depth > MAX_EVAL_DEPTH) return 0;
    switch (expr.kind) {
      case 'NUMBER':
        return clampFinite(expr.value, 0, -1_000_000, 1_000_000);
      case 'VAR':
        return typeof expr.name === 'string' ? (this.variables.get(expr.name) ?? 0) : 0;
      case 'SENSOR_DISTANCE':
        return Math.round(clampFinite(sensors.distancePx, 0, 0, 10_000));
      case 'SENSOR_DISTANCE_LEFT':
        return Math.round(clampFinite(sensors.distanceLeftPx ?? sensors.distancePx, 0, 0, 10_000));
      case 'SENSOR_DISTANCE_RIGHT':
        return Math.round(clampFinite(sensors.distanceRightPx ?? sensors.distancePx, 0, 0, 10_000));
      case 'SENSOR_BATTERY':
        return Math.round(clampFinite(sensors.batteryPct, 0, 0, 100));
      case 'SENSOR_LIGHT':
        return 100;
      case 'ENEMY_DISTANCE':
        return Math.round(clampFinite(sensors.enemyDistancePx ?? sensors.distancePx, 0, 0, 10_000));
      case 'ENEMY_ANGLE':
        return Math.round(clampFinite(sensors.enemyAngleDeg ?? 0, 0, -180, 180));
      case 'SELF_HP':
        return Math.round(clampFinite(sensors.selfHpPct ?? 100, 100, 0, 100));
      case 'ARENA_CENTER_DIST':
        return Math.round(clampFinite(sensors.arenaCenterDistPx ?? 0, 0, 0, 10_000));
      case 'ZONE_DISTANCE':
        return Math.round(clampFinite(sensors.zoneDistancePx ?? 0, 0, 0, 10_000));
      default:
        return 0;
    }
  }

  private evalCond(cond: RobotCondition | undefined, sensors: SensorSnapshot, depth = 0): boolean {
    if (!cond || depth > MAX_EVAL_DEPTH) return false;
    switch (cond.kind) {
      case 'OBSTACLE_DETECTED':
        return Boolean(sensors.obstacleDetected);
      case 'TOUCH_ACTIVATED':
        return Boolean(sensors.touchActivated);
      case 'ABILITY_READY':
        return Boolean(sensors.abilityReady);
      case 'ENEMY_WITHIN':
        return clampFinite(sensors.enemyDistancePx ?? sensors.distancePx, Infinity, 0, 100_000) <= clampFinite(cond.distancePx, 0, 0, 5000);
      case 'HP_BELOW':
        return clampFinite(sensors.selfHpPct ?? 100, 100, 0, 100) < clampFinite(cond.pct, 0, 0, 100);
      case 'COMPARE': {
        const l = this.evalExpr(cond.left, sensors, depth + 1);
        const r = this.evalExpr(cond.right, sensors, depth + 1);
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
          default:
            return false;
        }
      }
      case 'LOGIC':
        return cond.op === 'AND'
          ? this.evalCond(cond.left, sensors, depth + 1) && this.evalCond(cond.right, sensors, depth + 1)
          : this.evalCond(cond.left, sensors, depth + 1) || this.evalCond(cond.right, sensors, depth + 1);
      case 'NOT':
        return !this.evalCond(cond.operand, sensors, depth + 1);
      default:
        return false;
    }
  }

  private resolveCenterBearing(sensors: SensorSnapshot): number | null {
    if (typeof sensors.arenaCenterAngleDeg === 'number' && Number.isFinite(sensors.arenaCenterAngleDeg)) {
      return normalizeAngle180(sensors.arenaCenterAngleDeg);
    }
    if (
      typeof sensors.selfX === 'number' &&
      Number.isFinite(sensors.selfX) &&
      typeof sensors.selfY === 'number' &&
      Number.isFinite(sensors.selfY) &&
      typeof sensors.selfAngleDeg === 'number' &&
      Number.isFinite(sensors.selfAngleDeg) &&
      typeof sensors.arenaCenterX === 'number' &&
      Number.isFinite(sensors.arenaCenterX) &&
      typeof sensors.arenaCenterY === 'number' &&
      Number.isFinite(sensors.arenaCenterY)
    ) {
      const targetDeg = (Math.atan2(sensors.arenaCenterY - sensors.selfY, sensors.arenaCenterX - sensors.selfX) * 180) / Math.PI;
      return normalizeAngle180(targetDeg - sensors.selfAngleDeg);
    }
    return null;
  }

  step(dtSec: number, sensors: SensorSnapshot, maxStepsPerTick = 12): InterpreterOutput {
    const dt = clampFinite(dtSec, 0, 0, 0.25);
    const stepLimit = Math.floor(clampFinite(maxStepsPerTick, 12, 1, 64));

    if (this.obstacleCooldownSec > 0) {
      this.obstacleCooldownSec = Math.max(0, this.obstacleCooldownSec - dt);
    }

    const onLowBattery = Array.isArray(this.program?.onLowBattery) ? this.program.onLowBattery : [];
    if (
      !this.lowBatteryFired &&
      clampFinite(sensors.batteryPct, 100, 0, 100) < 25 &&
      onLowBattery.length > 0 &&
      this.stack.length < MAX_STACK_DEPTH
    ) {
      this.lowBatteryFired = true;
      this.pushLog('EVENT: Battery < 25% triggered.');
      this.stack.push({ list: onLowBattery, index: 0, kind: 'seq' });
    }

    const onObstacle = Array.isArray(this.program?.onObstacle) ? this.program.onObstacle : [];
    const inObstacleHandler = this.stack.some((frame) => frame.isObstacle);
    if (
      sensors.obstacleDetected &&
      this.obstacleCooldownSec <= 0 &&
      onObstacle.length > 0 &&
      !inObstacleHandler &&
      this.stack.length < MAX_STACK_DEPTH
    ) {
      this.obstacleCooldownSec = 0.7;
      this.pushLog('EVENT: Obstacle interrupt triggered.');
      this.stack.push({ list: onObstacle, index: 0, kind: 'seq', isObstacle: true });
    }

    let turnDeltaDeg = 0;
    let strafe = 0;
    let activateAbility = false;
    let performStrike = false;

    if (this.waitRemainingSec > 0) {
      this.waitRemainingSec = Math.max(0, this.waitRemainingSec - dt);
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

    while (this.stack.length > 0 && steps < stepLimit) {
      steps += 1;
      const top = this.stack[this.stack.length - 1];
      if (!Array.isArray(top.list) || top.index >= top.list.length) {
        if (top.kind === 'forever' && Array.isArray(top.list) && top.list.length > 0) {
          top.index = 0;
          break;
        } else if (top.kind === 'repeat' && (top.remaining ?? 0) > 1 && Array.isArray(top.list) && top.list.length > 0) {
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
      if (!inst) continue;
      this.activeBlockId = inst.blockId;

      switch (inst.type) {
        case 'MOVE_FORWARD':
          this.activeThrottle = clampFinite(inst.speed ?? 80, 80, 10, 100) / 100;
          break;
        case 'MOVE_BACKWARD':
          this.activeThrottle = -clampFinite(inst.speed ?? 60, 60, 10, 100) / 100;
          break;
        case 'TURN_LEFT':
          turnDeltaDeg -= clampFinite(inst.angle ?? 45, 45, -360, 360);
          break;
        case 'TURN_RIGHT':
          turnDeltaDeg += clampFinite(inst.angle ?? 45, 45, -360, 360);
          break;
        case 'STOP':
          this.activeThrottle = 0;
          newLogs.push('STOP motors');
          this.pushLog('STOP motors');
          break;
        case 'SET_MOTOR_SPEED':
          this.speedCapPct = clampFinite(inst.speed, 100, 10, 100);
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
          const ang = clampFinite(sensors.enemyAngleDeg ?? 0, 0, -180, 180);
          turnDeltaDeg += Math.sign(ang) * Math.min(Math.abs(ang), 240 * dt);
          break;
        }
        case 'CHASE_ENEMY': {
          const ang = clampFinite(sensors.enemyAngleDeg ?? 0, 0, -180, 180);
          turnDeltaDeg += Math.sign(ang) * Math.min(Math.abs(ang), 200 * dt);
          this.activeThrottle = clampFinite(inst.speed ?? 90, 90, 20, 100) / 100;
          break;
        }
        case 'ORBIT_ENEMY': {
          const ang = clampFinite(sensors.enemyAngleDeg ?? 0, 0, -180, 180);
          const dist = clampFinite(sensors.enemyDistancePx ?? sensors.distancePx, 200, 0, 10_000);
          turnDeltaDeg += Math.sign(ang) * Math.min(Math.abs(ang), 210 * dt);
          strafe = inst.direction === 'LEFT' ? -0.85 : 0.85;
          this.activeThrottle = dist > 190 ? 0.52 : dist < 110 ? -0.35 : 0.14;
          break;
        }
        case 'HOLD_CENTER': {
          const centerDist = clampFinite(sensors.arenaCenterDistPx ?? 0, 0, 0, 10_000);
          if (centerDist > 45) {
            this.activeThrottle = 0.78;
            const centerBearing = this.resolveCenterBearing(sensors);
            if (sensors.obstacleDetected) {
              const dl = clampFinite(sensors.distanceLeftPx ?? 100, 100, 0, 10_000);
              const dr = clampFinite(sensors.distanceRightPx ?? 100, 100, 0, 10_000);
              turnDeltaDeg += (dl > dr ? -1 : 1) * 140 * dt;
            } else if (centerBearing !== null) {
              turnDeltaDeg += Math.sign(centerBearing) * Math.min(Math.abs(centerBearing), 200 * dt);
            }
          } else {
            this.activeThrottle = 0.15;
            turnDeltaDeg += 45 * dt;
          }
          break;
        }
        case 'RETREAT_FROM_ENEMY': {
          const ang = clampFinite(sensors.enemyAngleDeg ?? 0, 0, -180, 180);
          turnDeltaDeg += Math.sign(ang) * Math.min(Math.abs(ang), 140 * dt);
          this.activeThrottle = -0.85;
          strafe = ang >= 0 ? -0.4 : 0.4;
          break;
        }
        case 'WAIT':
          this.waitRemainingSec = clampFinite(inst.seconds, 0, 0, 10);
          steps = stepLimit;
          break;
        case 'SET_VAR':
          this.setVar(inst.name, this.evalExpr(inst.value, sensors));
          break;
        case 'CHANGE_VAR':
          this.setVar(inst.name, (this.variables.get(inst.name) ?? 0) + this.evalExpr(inst.delta, sensors));
          break;
        case 'IF': {
          const ok = this.evalCond(inst.condition, sensors);
          const branch = ok ? inst.thenBranch : inst.elseBranch;
          if (Array.isArray(branch) && branch.length > 0 && this.stack.length < MAX_STACK_DEPTH) {
            this.stack.push({ list: branch, index: 0, kind: 'seq' });
          }
          break;
        }
        case 'REPEAT': {
          const count = Math.floor(clampFinite(inst.count, 0, 0, 1000));
          if (count > 0 && Array.isArray(inst.body) && inst.body.length > 0 && this.stack.length < MAX_STACK_DEPTH) {
            this.stack.push({
              list: inst.body,
              index: 0,
              kind: 'repeat',
              remaining: count,
            });
          }
          break;
        }
        case 'FOREVER':
          if (Array.isArray(inst.body) && inst.body.length > 0 && this.stack.length < MAX_STACK_DEPTH) {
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
      throttle: clampFinite(this.activeThrottle, 0, -1, 1),
      strafe: clampFinite(strafe, 0, -1, 1),
      turnDeltaDeg: clampFinite(turnDeltaDeg, 0, -720, 720),
      speedCapPct: clampFinite(this.speedCapPct, 100, 10, 100),
      activateAbility,
      performStrike,
      activeBlockId: this.activeBlockId,
      logs: newLogs,
      finished: this.finished,
    };
  }
}
