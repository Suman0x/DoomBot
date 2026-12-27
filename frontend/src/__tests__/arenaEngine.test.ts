import { describe, it, expect } from 'vitest';
import {
  ARENA_CENTER_X,
  ARENA_CENTER_Y,
  ARENA_ENVIRONMENTS,
  ARENA_HEIGHT,
  ARENA_WIDTH,
  applyMpPlayerInput,
  BATTLE_ABILITY_SPECS,
  createMpPlayerState,
  createMpRoomState,
  getArenaLayoutGeometry,
  getEnvCargoPods,
  getEnvIcePools,
  integrateBotKinematics,
  normalizeArenaEnvironment,
  performMpAttack,
  restoreMpRoomInterpreters,
  sanitizeMpRoom,
  SPAWN_P1,
  SPAWN_P2,
  stepMpSimulation,
  SUMO_INITIAL_RADIUS,
  updateMpRoomSettings,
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

  it('supports layout propagation, input seq & peakSpeed telemetry, interpreter recovery, and 0.45s pulverizer telegraph', () => {
    const p1 = createMpPlayerState(
      { connectionId: 'c1', userId: 'u1', username: 'One', robotId: 'r1', robotName: 'Alpha' },
      null,
      0
    );
    const p2 = createMpPlayerState(
      { connectionId: 'c2', userId: 'u2', username: 'Two', robotId: 'r2', robotName: 'Beta' },
      null,
      1
    );
    const room = createMpRoomState('LAYOUT1', 'last_standing', [p1, p2], 'hazard_cross');
    expect(room.layout).toBe('hazard_cross');

    updateMpRoomSettings(room, { mode: 'king_of_arena', layout: 'standard' });
    expect(room.mode).toBe('king_of_arena');
    expect(room.layout).toBe('standard');

    // Simulate DO hibernation snapshot restoration stripping interpreter instances
    room.players[0].interpreter = null as any;
    restoreMpRoomInterpreters(room);
    expect(room.players[0].interpreter).toBeTruthy();

    room.status = 'running';
    applyMpPlayerInput(room, 'u1', { throttle: 1, turn: 0, boost: true, seq: 42 });
    const simPre = stepMpSimulation(room, 0.05);
    expect(simPre).toBeDefined();

    // Position P1 directly over standard-layout pulverizer (375, 102)
    room.players[0].x = 375;
    room.players[0].y = 102;
    room.players[0].vx = 0;
    room.players[0].vy = 0;

    const armStep = stepMpSimulation(room, 0.05);
    expect(armStep.events.some((e) => e.type === 'pulverizer_arm')).toBe(true);

    let slammed = false;
    for (let i = 0; i < 12; i++) {
      const s = stepMpSimulation(room, 0.05);
      if (s.events.some((e) => e.type === 'pulverizer_slam')) {
        slammed = true;
        break;
      }
    }
    expect(slammed).toBe(true);

    const snap = sanitizeMpRoom(room, true);
    expect(snap.layout).toBe('standard');
    expect(snap.players[0].lastInputSeq).toBe(42);
    expect(typeof snap.players[0].peakSpeed).toBe('number');
    expect(snap.players[0].peakSpeed).toBeGreaterThanOrEqual(0);
    expect(typeof snap.players[0].energyEfficiency).toBe('number');
  });

  it('simulates Cryo Vault, Orbital Deck, and Jungle Ruin mechanics across physics & MP rooms', () => {
    expect(ARENA_ENVIRONMENTS.map((e) => e.id)).toEqual([
      'battlebox',
      'cryo_vault',
      'orbital_deck',
      'overgrown_ruin',
      'obsidian_core',
    ]);
    expect(normalizeArenaEnvironment('cyber')).toBe('battlebox');
    expect(normalizeArenaEnvironment('cryo_vault')).toBe('cryo_vault');
    expect(normalizeArenaEnvironment('obsidian_core')).toBe('obsidian_core');

    // Cryo Vault: ice pools + shatterable crystal barriers + burn quench
    const p1 = createMpPlayerState({ connectionId: 'c1', userId: 'u1', username: 'Cryo1', robotId: 'r1', robotName: 'Ice' }, null, 0);
    const p2 = createMpPlayerState({ connectionId: 'c2', userId: 'u2', username: 'Cryo2', robotId: 'r2', robotName: 'Rime' }, null, 1);
    const cryoRoom = createMpRoomState('CRYO1', 'last_standing', [p1, p2], 'standard', 'cryo_vault');
    cryoRoom.status = 'running';
    const icePool = getEnvIcePools('cryo_vault', 'last_standing')[0];
    cryoRoom.players[0].x = icePool.x;
    cryoRoom.players[0].y = icePool.y;
    cryoRoom.players[0].burnSec = 3.0;
    const cryoSnap = sanitizeMpRoom(cryoRoom, true);
    expect(cryoSnap.environment).toBe('cryo_vault');
    expect(cryoSnap.envBarriers?.length).toBeGreaterThan(0);

    stepMpSimulation(cryoRoom, 0.05);
    expect(cryoRoom.players[0].burnSec).toBeLessThan(2.9);

    // Orbital Deck: cargo pod orbits deterministically
    const podsT0 = getEnvCargoPods('orbital_deck', 'last_standing', 0);
    const podsT2 = getEnvCargoPods('orbital_deck', 'last_standing', 2);
    expect(podsT0.length).toBe(2);
    expect(Math.hypot(podsT2[0].x - podsT0[0].x, podsT2[0].y - podsT0[0].y)).toBeGreaterThan(20);

    // Overgrown Ruin: pressure plate 0.65s wind-up -> plate_arm -> plate_trigger
    const ruinRoom = createMpRoomState('RUIN1', 'last_standing', [p1, p2], 'standard', 'overgrown_ruin');
    ruinRoom.status = 'running';
    ruinRoom.players[0].x = ARENA_CENTER_X;
    ruinRoom.players[0].y = ARENA_CENTER_Y;
    const armEv = stepMpSimulation(ruinRoom, 0.05);
    expect(armEv.events.some((e) => e.type === 'plate_arm')).toBe(true);
    let exploded = false;
    for (let i = 0; i < 16; i++) {
      if (stepMpSimulation(ruinRoom, 0.05).events.some((e) => e.type === 'plate_trigger')) {
        exploded = true;
        break;
      }
    }
    expect(exploded).toBe(true);
  });
});
