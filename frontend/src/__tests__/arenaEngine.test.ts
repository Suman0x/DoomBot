import { describe, it, expect } from 'vitest';
import {
  ARENA_CENTER_X,
  ARENA_CENTER_Y,
  ARENA_HEIGHT,
  ARENA_WIDTH,
  BATTLE_ABILITY_SPECS,
  createMpPlayerState,
  createMpRoomState,
  getArenaLayoutGeometry,
  integrateBotKinematics,
  performMpAttack,
  SPAWN_P1,
  SPAWN_P2,
  stepMpSimulation,
  SUMO_INITIAL_RADIUS,
} from '@doombot/shared';

describe('50% Expanded Battle Arena & Shared Simulation Engine', () => {
  it('uses 1350x780 arena dimensions (50% larger than 900x520) and valid layout bounds', () => {
    expect(ARENA_WIDTH).toBe(1350);
    expect(ARENA_HEIGHT).toBe(780);
    expect(ARENA_CENTER_X).toBe(675);
    expect(ARENA_CENTER_Y).toBe(390);
    expect(SUMO_INITIAL_RADIUS).toBe(322);
    expect(SPAWN_P1).toEqual({ x: 270, y: 390, angle: 0 });
    expect(SPAWN_P2).toEqual({ x: 1080, y: 390, angle: 180 });

    const modes = ['last_standing', 'sumo', 'king_of_arena', 'capture_flag'] as const;
    const layouts = ['standard', 'open_pit', 'hazard_cross'] as const;
    for (const m of modes) {
      for (const l of layouts) {
        const geom = getArenaLayoutGeometry(m, l);
        for (const item of [...geom.pillars, ...geom.pads, ...geom.saws, ...geom.flippers, ...geom.pulverizers]) {
          expect(item.x).toBeGreaterThan(0);
          expect(item.x).toBeLessThan(ARENA_WIDTH);
          expect(item.y).toBeGreaterThan(0);
          expect(item.y).toBeLessThan(ARENA_HEIGHT);
        }
      }
    }
  });

  it('clamps bot kinematics within expanded 1350x780 walls and applies wall slam', () => {
    const bot = {
      x: ARENA_WIDTH - 28,
      y: ARENA_CENTER_Y,
      vx: 300,
      vy: 0,
      angle: 0,
      angularVel: 0,
      hp: 100,
      energy: 100,
      maxEnergy: 180,
      speedStat: 60,
      accelStat: 60,
      durabilityStat: 50,
      stabilityStat: 50,
      weightStat: 18,
      hasFrontArmor: false,
      ability: BATTLE_ABILITY_SPECS.overdrive_dash,
      abilityActiveSec: 0,
      empSlowSec: 0,
      knockbackLockSec: 0.25,
      parryWindowSec: 0,
      wallSlamCooldownSec: 0,
      brownout: false,
      boosting: false,
    };
    const { wallSlamDmg } = integrateBotKinematics(bot, { throttle: 0, strafe: 0, speedCapPct: 100 }, 0.05, [], []);
    expect(bot.x).toBeLessThanOrEqual(ARENA_WIDTH - 26);
    expect(bot.vx).toBeLessThan(0);
    expect(wallSlamDmg).toBeGreaterThan(0);
    expect(bot.hp).toBeLessThan(100);
  });

  it('awards +300 Sumo ring-out score symmetrically and supports Overcharge crates in MP', () => {
    const p1 = createMpPlayerState(
      { connectionId: 'c1', userId: 'u1', username: 'alpha', robotId: 'r1', robotName: 'Alpha' },
      null,
      0
    );
    const p2 = createMpPlayerState(
      { connectionId: 'c2', userId: 'u2', username: 'beta', robotId: 'r2', robotName: 'Beta' },
      null,
      1
    );
    const room = createMpRoomState('SUMO01', 'sumo', [p1, p2]);
    room.status = 'running';
    p1.x = ARENA_CENTER_X + SUMO_INITIAL_RADIUS + 20;
    p1.y = ARENA_CENTER_Y;

    const res = stepMpSimulation(room, 0.05);
    expect(res.finished).toBe(true);
    expect(res.winnerIndex).toBe(1);
    expect(p2.score).toBeGreaterThanOrEqual(300);

    // Overcharge crate pickup & reduced weapon energy cost
    const room2 = createMpRoomState('OVC001', 'last_standing', [
      createMpPlayerState({ connectionId: 'c1', userId: 'u1', username: 'alpha', robotId: 'r1', robotName: 'Alpha' }, null, 0),
      createMpPlayerState({ connectionId: 'c2', userId: 'u2', username: 'beta', robotId: 'r2', robotName: 'Beta' }, null, 1),
    ]);
    room2.status = 'running';
    room2.repairCrate = { x: room2.players[0].x, y: room2.players[0].y, kind: 'overcharge' };
    room2.players[0].energy = 2; // below normal weapon cost, but overcharge waives energy cost
    const step2 = stepMpSimulation(room2, 0.05);
    expect(step2.events.some((e) => e.type === 'overcharge')).toBe(true);
    expect(room2.players[0].overchargeSec).toBeGreaterThan(0);
    const atk = performMpAttack(room2, 'u1');
    expect(atk.ok).toBe(true);
  });
});
