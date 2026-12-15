import React, { useEffect, useRef } from 'react';
import { RobotDesign, SafeRobotInterpreter } from '@doombot/shared';

export interface PreviewTelemetry {
  running: boolean;
  sensorLeftPx: number;
  sensorDistancePx: number;
  sensorRightPx: number;
  speedPxPerSec: number;
  activeBlockId?: string;
}

interface StudioPreviewCanvasProps {
  robot: RobotDesign;
  running: boolean;
  hasTargetDummy: boolean;
  resetToken: number;
  onTelemetry?: (t: PreviewTelemetry) => void;
  onLog?: (msg: string) => void;
}

const ARENA_W = 900;
const ARENA_H = 520;
const OBSTACLES = [
  { x: 310, y: 150, w: 68, h: 120 },
  { x: 560, y: 290, w: 78, h: 105 },
];

function raycastDistance(
  x: number,
  y: number,
  angleDeg: number,
  maxDist: number
): number {
  const rad = (angleDeg * Math.PI) / 180;
  const dx = Math.cos(rad);
  const dy = Math.sin(rad);
  for (let d = 14; d <= maxDist; d += 8) {
    const px = x + dx * d;
    const py = y + dy * d;
    if (px <= 16 || px >= ARENA_W - 16 || py <= 16 || py >= ARENA_H - 16) return d;
    for (const ob of OBSTACLES) {
      if (px >= ob.x && px <= ob.x + ob.w && py >= ob.y && py <= ob.y + ob.h) return d;
    }
  }
  return maxDist;
}

export const StudioPreviewCanvas: React.FC<StudioPreviewCanvasProps> = ({
  robot,
  running,
  hasTargetDummy,
  resetToken,
  onTelemetry,
  onLog,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const runningRef = useRef(running);
  runningRef.current = running;
  const dummyRef = useRef(hasTargetDummy);
  dummyRef.current = hasTargetDummy;
  const cbRef = useRef({ onTelemetry, onLog });
  cbRef.current = { onTelemetry, onLog };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const fallbackProgram = {
      version: 1,
      onStart: [{ id: 'f', type: 'FOREVER' as const, body: [{ id: 'm', type: 'MOVE_FORWARD' as const, speed: 75 }] }],
      onObstacle: [],
      onLowBattery: [],
      variables: [],
      blockCount: 2,
    };

    const interp = new SafeRobotInterpreter(robot.program?.compiled || fallbackProgram);
    const bot = { x: 180, y: 260, angle: 0, vx: 0, vy: 0, energy: 100 };
    const dummy = { x: 640, y: 210 };
    const trail: { x: number; y: number }[] = [];
    let strikeFlash = 0;
    let trailTimer = 0;
    let telemTimer = 0;
    let lastTs = performance.now();
    let rafId = 0;

    const range = Math.max(120, robot.stats?.sensorRange || 160);
    const maxSpd = 120 + (robot.stats?.speed || 50) * 1.9;
    const bodyCol = robot.appearance?.primaryColor || '#38BDF8';
    const ledCol = robot.appearance?.ledColor || '#648CFF';

    const loop = (now: number) => {
      rafId = requestAnimationFrame(loop);
      const dt = Math.min(0.05, (now - lastTs) / 1000);
      lastTs = now;

      const dC = raycastDistance(bot.x, bot.y, bot.angle, range);
      const dL = raycastDistance(bot.x, bot.y, bot.angle - 32, range);
      const dR = raycastDistance(bot.x, bot.y, bot.angle + 32, range);
      const enemyDist = dummyRef.current ? Math.hypot(dummy.x - bot.x, dummy.y - bot.y) : dC;
      const enemyBearDeg = dummyRef.current
        ? ((((Math.atan2(dummy.y - bot.y, dummy.x - bot.x) * 180) / Math.PI) - bot.angle + 540) % 360) - 180
        : 0;

      if (runningRef.current) {
        const out = interp.step(dt, {
          distancePx: dC,
          distanceLeftPx: dL,
          distanceRightPx: dR,
          obstacleDetected: dC < range * 0.55 || dL < range * 0.45 || dR < range * 0.45,
          touchActivated: dC < 26,
          batteryPct: bot.energy,
          enemyDistancePx: enemyDist,
          enemyAngleDeg: enemyBearDeg,
          selfHpPct: 100,
          arenaCenterDistPx: Math.hypot(bot.x - ARENA_W / 2, bot.y - ARENA_H / 2),
          abilityReady: true,
        });

        if (out.turnDeltaDeg !== 0) bot.angle += out.turnDeltaDeg;
        if (out.performStrike) strikeFlash = 0.16;

        const rad = (bot.angle * Math.PI) / 180;
        const perp = rad + Math.PI / 2;
        const spd = maxSpd * (out.speedCapPct / 100);
        bot.vx = (Math.cos(rad) * out.throttle + Math.cos(perp) * (out.strafe || 0)) * spd;
        bot.vy = (Math.sin(rad) * out.throttle + Math.sin(perp) * (out.strafe || 0)) * spd;
        bot.x = Math.max(26, Math.min(ARENA_W - 26, bot.x + bot.vx * dt));
        bot.y = Math.max(26, Math.min(ARENA_H - 26, bot.y + bot.vy * dt));

        for (const ob of OBSTACLES) {
          if (bot.x > ob.x - 18 && bot.x < ob.x + ob.w + 18 && bot.y > ob.y - 18 && bot.y < ob.y + ob.h + 18) {
            bot.x -= bot.vx * dt * 1.4;
            bot.y -= bot.vy * dt * 1.4;
          }
        }

        if (strikeFlash > 0) strikeFlash = Math.max(0, strikeFlash - dt);
        trailTimer += dt;
        if (trailTimer >= 0.06) {
          trailTimer = 0;
          trail.push({ x: bot.x, y: bot.y });
          if (trail.length > 35) trail.shift();
        }
        telemTimer += dt;
        if (telemTimer >= 0.08) {
          telemTimer = 0;
          cbRef.current.onTelemetry?.({
            running: true,
            sensorLeftPx: Math.round(dL),
            sensorDistancePx: Math.round(dC),
            sensorRightPx: Math.round(dR),
            speedPxPerSec: Math.round(Math.hypot(bot.vx, bot.vy)),
            activeBlockId: out.activeBlockId,
          });
        }
        if (out.logs.length > 0) out.logs.forEach((l) => cbRef.current.onLog?.(l));
      }

      // Render 2D Test Arena
      ctx.fillStyle = '#08080A';
      ctx.fillRect(0, 0, ARENA_W, ARENA_H);

      // Subtle Grid
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
      ctx.lineWidth = 1;
      for (let gx = 0; gx <= ARENA_W; gx += 45) {
        ctx.beginPath();
        ctx.moveTo(gx, 0);
        ctx.lineTo(gx, ARENA_H);
        ctx.stroke();
      }
      for (let gy = 0; gy <= ARENA_H; gy += 45) {
        ctx.beginPath();
        ctx.moveTo(0, gy);
        ctx.lineTo(ARENA_W, gy);
        ctx.stroke();
      }

      // Perimeter Border
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 8;
      ctx.strokeRect(4, 4, ARENA_W - 8, ARENA_H - 8);

      // Obstacle Crates
      for (const ob of OBSTACLES) {
        ctx.fillStyle = '#1E293B';
        ctx.fillRect(ob.x, ob.y, ob.w, ob.h);
        ctx.strokeStyle = '#F59E0B';
        ctx.lineWidth = 2;
        ctx.strokeRect(ob.x, ob.y, ob.w, ob.h);
      }

      // Optional Target Dummy
      if (dummyRef.current) {
        ctx.fillStyle = 'rgba(248, 113, 113, 0.2)';
        ctx.beginPath();
        ctx.arc(dummy.x, dummy.y, 26, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#F87171';
        ctx.lineWidth = 2.5;
        ctx.stroke();
        ctx.fillStyle = '#F87171';
        ctx.font = 'bold 12px monospace';
        ctx.textAlign = 'center';
        ctx.fillText('TARGET', dummy.x, dummy.y - 32);
      }

      // Path Trail
      if (trail.length > 1) {
        ctx.strokeStyle = 'rgba(100, 140, 255, 0.45)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(trail[0].x, trail[0].y);
        for (let i = 1; i < trail.length; i++) ctx.lineTo(trail[i].x, trail[i].y);
        ctx.stroke();
      }

      // Sensor Rays (Left, Center, Right)
      [
        { ang: bot.angle - 32, dist: dL, col: 'rgba(100, 140, 255, 0.45)' },
        { ang: bot.angle, dist: dC, col: dC < range * 0.55 ? 'rgba(237, 106, 96, 0.85)' : 'rgba(108, 233, 158, 0.78)' },
        { ang: bot.angle + 32, dist: dR, col: 'rgba(56, 189, 248, 0.45)' },
      ].forEach((r) => {
        const rr = (r.ang * Math.PI) / 180;
        ctx.strokeStyle = r.col;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(bot.x, bot.y);
        ctx.lineTo(bot.x + Math.cos(rr) * r.dist, bot.y + Math.sin(rr) * r.dist);
        ctx.stroke();
      });

      // Robot Hull
      ctx.save();
      ctx.translate(bot.x, bot.y);
      ctx.rotate((bot.angle * Math.PI) / 180);
      ctx.fillStyle = bodyCol;
      ctx.strokeStyle = ledCol;
      ctx.lineWidth = 3;
      ctx.fillRect(-18, -14, 36, 28);
      ctx.strokeRect(-18, -14, 36, 28);
      ctx.fillStyle = ledCol;
      ctx.fillRect(10, -8, 6, 16);
      if (strikeFlash > 0) {
        ctx.fillStyle = '#FBBF24';
        ctx.beginPath();
        ctx.arc(28, 0, 12, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    };

    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [robot.id, robot.program?.updatedAt, resetToken]);

  return (
    <canvas
      ref={canvasRef}
      width={ARENA_W}
      height={ARENA_H}
      className="w-full h-full object-contain rounded bg-[#08080A]"
    />
  );
};
