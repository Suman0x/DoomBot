import React, { useEffect, useRef } from 'react';
import { ARENA_HEIGHT, ARENA_WIDTH, resolveRobotWeapon, RobotDesign, SafeRobotInterpreter } from '@doombot/shared';

export interface PreviewTelemetry {
  running: boolean;
  sensorLeftPx: number;
  sensorDistancePx: number;
  sensorRightPx: number;
  enemyDistancePx: number;
  enemyAngleDeg: number;
  speedPxPerSec: number;
  throttle: number;
  turnDeltaDeg: number;
  speedCapPct: number;
  activeBlockId?: string;
}

interface StudioPreviewCanvasProps {
  robot: RobotDesign;
  running: boolean;
  hasTargetDummy: boolean;
  selfHpPct?: number;
  resetToken: number;
  stepSignal?: number;
  onTelemetry?: (t: PreviewTelemetry) => void;
  onLog?: (msg: string) => void;
}

const OBSTACLES = [
  { x: 440, y: 205, w: 86, h: 150 },
  { x: 825, y: 425, w: 96, h: 140 },
];

function raycastDistance(x: number, y: number, angleDeg: number, maxDist: number): number {
  const rad = (angleDeg * Math.PI) / 180;
  const dx = Math.cos(rad);
  const dy = Math.sin(rad);
  for (let d = 16; d <= maxDist; d += 10) {
    const px = x + dx * d;
    const py = y + dy * d;
    if (px <= 22 || px >= ARENA_WIDTH - 22 || py <= 22 || py >= ARENA_H_MINUS_PAD) return d;
    for (const ob of OBSTACLES) {
      if (px >= ob.x && px <= ob.x + ob.w && py >= ob.y && py <= ob.y + ob.h) return d;
    }
  }
  return maxDist;
}

const ARENA_H_MINUS_PAD = ARENA_HEIGHT - 22;

export const StudioPreviewCanvas: React.FC<StudioPreviewCanvasProps> = ({
  robot,
  running,
  hasTargetDummy,
  selfHpPct = 100,
  resetToken,
  stepSignal = 0,
  onTelemetry,
  onLog,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const runningRef = useRef(running);
  runningRef.current = running;
  const dummyRef = useRef(hasTargetDummy);
  dummyRef.current = hasTargetDummy;
  const hpRef = useRef(selfHpPct);
  hpRef.current = selfHpPct;
  const stepReqRef = useRef(0);
  const lastStepSignalRef = useRef(stepSignal);
  if (stepSignal !== lastStepSignalRef.current) {
    lastStepSignalRef.current = stepSignal;
    stepReqRef.current += 1;
  }

  const dummyPosRef = useRef({ x: 960, y: 390 });
  const draggingDummyRef = useRef(false);
  const cbRef = useRef({ onTelemetry, onLog });
  cbRef.current = { onTelemetry, onLog };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    dummyPosRef.current = { x: 960, y: 390 };

    const fallbackProgram = {
      version: 1,
      onStart: [{ id: 'f', type: 'FOREVER' as const, body: [{ id: 'm', type: 'MOVE_FORWARD' as const, speed: 75 }] }],
      onObstacle: [],
      onLowBattery: [],
      variables: [],
      blockCount: 2,
    };

    const interp = new SafeRobotInterpreter(robot.program?.compiled || fallbackProgram);
    const bot = { x: 270, y: 390, angle: 0, vx: 0, vy: 0, energy: 100 };
    const trail: { x: number; y: number }[] = [];
    let strikeFlash = 0;
    let abilityFlash = 0;
    let trailTimer = 0;
    let telemTimer = 0;
    let lastTs = performance.now();
    let rafId = 0;

    const weaponSpec = resolveRobotWeapon(robot.chassisType, robot.components);
    const weaponRange = weaponSpec.rangePx || 120;
    const range = Math.max(150, robot.stats?.sensorRange || 180);
    const maxSpd = 138 + (robot.stats?.speed || 50) * 2.15;
    const bodyCol = robot.appearance?.primaryColor || '#38BDF8';
    const ledCol = robot.appearance?.ledColor || '#648CFF';

    const pushTelemetrySnapshot = (
      dL: number,
      dC: number,
      dR: number,
      enemyDist: number,
      enemyBearDeg: number,
      out?: { throttle: number; turnDeltaDeg: number; speedCapPct: number; activeBlockId?: string }
    ) => {
      cbRef.current.onTelemetry?.({
        running: runningRef.current,
        sensorLeftPx: Math.round(dL),
        sensorDistancePx: Math.round(dC),
        sensorRightPx: Math.round(dR),
        enemyDistancePx: Math.round(enemyDist),
        enemyAngleDeg: Math.round(enemyBearDeg),
        speedPxPerSec: Math.round(Math.hypot(bot.vx, bot.vy)),
        throttle: out ? out.throttle : 0,
        turnDeltaDeg: out ? out.turnDeltaDeg : 0,
        speedCapPct: out ? out.speedCapPct : 100,
        activeBlockId: out?.activeBlockId,
      });
    };

    const advanceStep = (dt: number, emitImmediate = false) => {
      const dC = raycastDistance(bot.x, bot.y, bot.angle, range);
      const dL = raycastDistance(bot.x, bot.y, bot.angle - 32, range);
      const dR = raycastDistance(bot.x, bot.y, bot.angle + 32, range);
      const dummy = dummyPosRef.current;
      const enemyDist = dummyRef.current ? Math.hypot(dummy.x - bot.x, dummy.y - bot.y) : dC;
      const enemyBearDeg = dummyRef.current
        ? ((((Math.atan2(dummy.y - bot.y, dummy.x - bot.x) * 180) / Math.PI) - bot.angle + 540) % 360) - 180
        : 0;

      const out = interp.step(dt, {
        distancePx: dC,
        distanceLeftPx: dL,
        distanceRightPx: dR,
        obstacleDetected: dC < range * 0.55 || dL < range * 0.45 || dR < range * 0.45,
        touchActivated: dC < 30,
        batteryPct: bot.energy,
        enemyDistancePx: enemyDist,
        enemyAngleDeg: enemyBearDeg,
        selfHpPct: hpRef.current,
        arenaCenterDistPx: Math.hypot(bot.x - ARENA_WIDTH / 2, bot.y - ARENA_HEIGHT / 2),
        abilityReady: true,
      });

      if (out.turnDeltaDeg !== 0) bot.angle += out.turnDeltaDeg;
      if (out.performStrike) strikeFlash = 0.2;
      if (out.activateAbility) abilityFlash = 0.35;

      const rad = (bot.angle * Math.PI) / 180;
      const perp = rad + Math.PI / 2;
      const spd = maxSpd * (out.speedCapPct / 100);
      bot.vx = (Math.cos(rad) * out.throttle + Math.cos(perp) * (out.strafe || 0)) * spd;
      bot.vy = (Math.sin(rad) * out.throttle + Math.sin(perp) * (out.strafe || 0)) * spd;
      bot.x = Math.max(28, Math.min(ARENA_WIDTH - 28, bot.x + bot.vx * dt));
      bot.y = Math.max(28, Math.min(ARENA_HEIGHT - 28, bot.y + bot.vy * dt));

      for (const ob of OBSTACLES) {
        if (bot.x > ob.x - 24 && bot.x < ob.x + ob.w + 24 && bot.y > ob.y - 24 && bot.y < ob.y + ob.h + 24) {
          bot.x -= bot.vx * dt * 1.45;
          bot.y -= bot.vy * dt * 1.45;
        }
      }

      trailTimer += dt;
      if (trailTimer >= 0.06 || emitImmediate) {
        trailTimer = 0;
        trail.push({ x: bot.x, y: bot.y });
        if (trail.length > 42) trail.shift();
      }
      telemTimer += dt;
      if (telemTimer >= 0.08 || emitImmediate) {
        telemTimer = 0;
        pushTelemetrySnapshot(dL, dC, dR, enemyDist, enemyBearDeg, out);
      }
      if (out.logs.length > 0) out.logs.forEach((l) => cbRef.current.onLog?.(l));
    };

    // Emit initial baseline telemetry immediately
    {
      const dC0 = raycastDistance(bot.x, bot.y, bot.angle, range);
      const dL0 = raycastDistance(bot.x, bot.y, bot.angle - 32, range);
      const dR0 = raycastDistance(bot.x, bot.y, bot.angle + 32, range);
      const dummy0 = dummyPosRef.current;
      const eDist0 = dummyRef.current ? Math.hypot(dummy0.x - bot.x, dummy0.y - bot.y) : dC0;
      const eBear0 = dummyRef.current
        ? ((((Math.atan2(dummy0.y - bot.y, dummy0.x - bot.x) * 180) / Math.PI) - bot.angle + 540) % 360) - 180
        : 0;
      pushTelemetrySnapshot(dL0, dC0, dR0, eDist0, eBear0);
    }

    const loop = (now: number) => {
      rafId = requestAnimationFrame(loop);
      const dt = Math.min(0.05, (now - lastTs) / 1000);
      lastTs = now;

      if (strikeFlash > 0) strikeFlash = Math.max(0, strikeFlash - dt);
      if (abilityFlash > 0) abilityFlash = Math.max(0, abilityFlash - dt);

      if (runningRef.current) {
        advanceStep(dt, false);
      } else if (stepReqRef.current > 0) {
        stepReqRef.current -= 1;
        advanceStep(0.14, true);
      } else if (draggingDummyRef.current) {
        const dC = raycastDistance(bot.x, bot.y, bot.angle, range);
        const dL = raycastDistance(bot.x, bot.y, bot.angle - 32, range);
        const dR = raycastDistance(bot.x, bot.y, bot.angle + 32, range);
        const dummy = dummyPosRef.current;
        const eDist = dummyRef.current ? Math.hypot(dummy.x - bot.x, dummy.y - bot.y) : dC;
        const eBear = dummyRef.current
          ? ((((Math.atan2(dummy.y - bot.y, dummy.x - bot.x) * 180) / Math.PI) - bot.angle + 540) % 360) - 180
          : 0;
        pushTelemetrySnapshot(dL, dC, dR, eDist, eBear);
      }

      const dC = raycastDistance(bot.x, bot.y, bot.angle, range);
      const dL = raycastDistance(bot.x, bot.y, bot.angle - 32, range);
      const dR = raycastDistance(bot.x, bot.y, bot.angle + 32, range);
      const dummy = dummyPosRef.current;

      // Render Scale-Accurate 1350x780 2D Test Arena
      ctx.fillStyle = '#08080A';
      ctx.fillRect(0, 0, ARENA_WIDTH, ARENA_HEIGHT);

      ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
      ctx.lineWidth = 1.5;
      for (let gx = 0; gx <= ARENA_WIDTH; gx += 67.5) {
        ctx.beginPath();
        ctx.moveTo(gx, 0);
        ctx.lineTo(gx, ARENA_HEIGHT);
        ctx.stroke();
      }
      for (let gy = 0; gy <= ARENA_HEIGHT; gy += 65) {
        ctx.beginPath();
        ctx.moveTo(0, gy);
        ctx.lineTo(ARENA_WIDTH, gy);
        ctx.stroke();
      }

      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 10;
      ctx.strokeRect(5, 5, ARENA_WIDTH - 10, ARENA_HEIGHT - 10);

      for (const ob of OBSTACLES) {
        ctx.fillStyle = '#1E293B';
        ctx.fillRect(ob.x, ob.y, ob.w, ob.h);
        ctx.strokeStyle = '#F59E0B';
        ctx.lineWidth = 3;
        ctx.strokeRect(ob.x, ob.y, ob.w, ob.h);
      }

      // Weapon Effective Range Circle (dashed gold)
      ctx.save();
      ctx.setLineDash([10, 10]);
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.28)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(bot.x, bot.y, Math.min(700, weaponRange), 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      // Target Dummy + Interactive Bearing Line
      if (dummyRef.current) {
        const distToDummy = Math.hypot(dummy.x - bot.x, dummy.y - bot.y);
        ctx.save();
        ctx.setLineDash([6, 8]);
        ctx.strokeStyle = distToDummy <= weaponRange ? 'rgba(108, 233, 158, 0.45)' : 'rgba(248, 113, 113, 0.35)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(bot.x, bot.y);
        ctx.lineTo(dummy.x, dummy.y);
        ctx.stroke();
        ctx.restore();

        ctx.fillStyle = 'rgba(248, 113, 113, 0.22)';
        ctx.beginPath();
        ctx.arc(dummy.x, dummy.y, 34, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#F87171';
        ctx.lineWidth = 3;
        ctx.stroke();

        ctx.fillStyle = '#FCA5A5';
        ctx.font = '600 17px "Geist Mono", monospace';
        ctx.textAlign = 'center';
        ctx.fillText(`DRAG TARGET (${Math.round(distToDummy)}px)`, dummy.x, dummy.y - 44);
      }

      if (trail.length > 1) {
        ctx.strokeStyle = 'rgba(100, 140, 255, 0.48)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(trail[0].x, trail[0].y);
        for (let i = 1; i < trail.length; i++) ctx.lineTo(trail[i].x, trail[i].y);
        ctx.stroke();
      }

      // Sensor Rays (Left, Center, Right)
      [
        { ang: bot.angle - 32, dist: dL, col: 'rgba(100, 140, 255, 0.5)' },
        { ang: bot.angle, dist: dC, col: dC < range * 0.55 ? 'rgba(237, 106, 96, 0.9)' : 'rgba(108, 233, 158, 0.85)' },
        { ang: bot.angle + 32, dist: dR, col: 'rgba(56, 189, 248, 0.5)' },
      ].forEach((r) => {
        const rr = (r.ang * Math.PI) / 180;
        const hx = bot.x + Math.cos(rr) * r.dist;
        const hy = bot.y + Math.sin(rr) * r.dist;
        ctx.strokeStyle = r.col;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(bot.x, bot.y);
        ctx.lineTo(hx, hy);
        ctx.stroke();
        ctx.fillStyle = r.col;
        ctx.beginPath();
        ctx.arc(hx, hy, 5, 0, Math.PI * 2);
        ctx.fill();
      });

      // Ability Ring Pulse
      if (abilityFlash > 0) {
        ctx.strokeStyle = '#38BDF8';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(bot.x, bot.y, 44 + (0.35 - abilityFlash) * 90, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Robot Hull
      ctx.save();
      ctx.translate(bot.x, bot.y);
      ctx.rotate((bot.angle * Math.PI) / 180);
      ctx.fillStyle = bodyCol;
      ctx.strokeStyle = ledCol;
      ctx.lineWidth = 4;
      ctx.fillRect(-26, -20, 52, 40);
      ctx.strokeRect(-26, -20, 52, 40);
      ctx.fillStyle = ledCol;
      ctx.fillRect(14, -12, 8, 24);
      if (strikeFlash > 0) {
        ctx.fillStyle = weaponSpec.color || '#FBBF24';
        ctx.beginPath();
        ctx.arc(38, 0, 18, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    };

    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [robot.id, robot.program?.updatedAt, robot.chassisType, resetToken]);

  const moveDummyToClientPos = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas || !dummyRef.current) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const ax = ((clientX - rect.left) / rect.width) * ARENA_WIDTH;
    const ay = ((clientY - rect.top) / rect.height) * ARENA_HEIGHT;
    dummyPosRef.current = {
      x: Math.max(40, Math.min(ARENA_WIDTH - 40, ax)),
      y: Math.max(40, Math.min(ARENA_HEIGHT - 40, ay)),
    };
  };

  return (
    <canvas
      ref={canvasRef}
      width={ARENA_WIDTH}
      height={ARENA_HEIGHT}
      onPointerDown={(e) => {
        if (!dummyRef.current) return;
        draggingDummyRef.current = true;
        e.currentTarget.setPointerCapture(e.pointerId);
        moveDummyToClientPos(e.clientX, e.clientY);
      }}
      onPointerMove={(e) => {
        if (draggingDummyRef.current) moveDummyToClientPos(e.clientX, e.clientY);
      }}
      onPointerUp={() => {
        draggingDummyRef.current = false;
      }}
      onPointerCancel={() => {
        draggingDummyRef.current = false;
      }}
      title={hasTargetDummy ? 'Click or drag to reposition the Target Dummy' : '2D Test Arena'}
      className={`w-full h-full object-contain rounded bg-[#08080A] ${hasTargetDummy ? 'cursor-crosshair' : ''}`}
    />
  );
};
