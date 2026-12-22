import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import http from 'http';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { io as ioc, Socket } from 'socket.io-client';
import {
  createMpPlayerState,
  createMpRoomState,
  performMpAttack,
  resetRoomForRematch,
  stepMpSimulation,
} from '@doombot/shared';

import type { Server as SocketServer } from 'socket.io';

const TEST_DB_FILE = path.join(os.tmpdir(), `doombot-mp-test-${Date.now()}.json`);
process.env.DOOMBOT_DATA_PATH = TEST_DB_FILE;
process.env.DOOMBOT_DATA_FILE = TEST_DB_FILE;
process.env.MONGODB_URI = '';

let server: http.Server;
let io: SocketServer;
let baseUrl: string;
let token1 = '';
let token2 = '';

async function registerUser(suffix: string) {
  const res = await fetch(`${baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      username: `mp_${suffix}`,
      email: `mp_${suffix}@doombot.test`,
      password: 'Password123!',
    }),
  });
  return (await res.json()) as { token: string; user: { id: string; username: string } };
}

function connectSocket(token?: string): Promise<Socket> {
  return new Promise((resolve, reject) => {
    const s = ioc(baseUrl, {
      path: '/socket.io',
      transports: ['websocket'],
      auth: token ? { token } : undefined,
      reconnection: false,
    });
    s.on('connect', () => resolve(s));
    s.on('connect_error', (err) => reject(err));
  });
}

function waitForEvent<T = any>(socket: Socket, event: string, predicate?: (data: T) => boolean): Promise<T> {
  return new Promise((resolve) => {
    const handler = (data: T) => {
      if (!predicate || predicate(data)) {
        socket.off(event, handler);
        resolve(data);
      }
    };
    socket.on(event, handler);
  });
}

beforeAll(async () => {
  const { createAppServer } = await import('../index');
  const appServer = await createAppServer();
  server = appServer.server;
  io = appServer.io;
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (addr && typeof addr === 'object') {
        baseUrl = `http://127.0.0.1:${addr.port}`;
      }
      resolve();
    });
  });

  const u1 = await registerUser(`p1_${Date.now()}`);
  const u2 = await registerUser(`p2_${Date.now()}`);
  token1 = u1.token;
  token2 = u2.token;
});

afterAll(async () => {
  await new Promise<void>((resolve) => io.close(() => resolve()));
  if (server.listening) {
    server.closeAllConnections?.();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
  if (fs.existsSync(TEST_DB_FILE)) {
    fs.unlinkSync(TEST_DB_FILE);
  }
});

describe('Authoritative Multiplayer Engine & Socket.IO', () => {
  it('simulates combat ticks, projectile hits, and clean rematch reset', () => {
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
    const room = createMpRoomState('ABC123', 'last_standing', [p1, p2]);
    room.status = 'running';
    room.projectiles.push({ ownerIndex: 0, x: 300, y: 260, vx: 300, vy: 0, damage: 10, lifeSec: 1 });
    room.repairCrate = { x: 450, y: 260 };

    p2.x = p1.x + 50;
    p2.y = p1.y;
    const atk = performMpAttack(room, 'u1');
    expect(atk.ok).toBe(true);
    expect(p2.hp).toBeLessThan(100);

    const step = stepMpSimulation(room, 0.05);
    expect(step.finished).toBe(false);

    resetRoomForRematch(room);
    expect(room.status).toBe('lobby');
    expect(room.projectiles.length).toBe(0);
    expect(room.repairCrate).toBeNull();
    expect(p2.hp).toBe(100);
  });

  it('rejects unauthenticated sockets, prevents same-user join, and awards forfeit on mid-match leave', async () => {
    await expect(connectSocket()).rejects.toThrow(/Authentication required/);

    const s1 = await connectSocket(token1);
    const s2 = await connectSocket(token2);

    try {
      const createdPromise = waitForEvent(s1, 'room:updated');
      s1.emit('room:create', { robotId: 'r1', robotName: 'Alpha', mode: 'last_standing' });
      const created = await createdPromise;
      expect(created.roomId).toHaveLength(8);

      // Same-user join must fail
      const s1Clone = await connectSocket(token1);
      const errPromise = waitForEvent(s1Clone, 'room:error');
      s1Clone.emit('room:join', { roomId: created.roomId, robotId: 'r1', robotName: 'Clone' });
      const err = await errPromise;
      expect(err.message).toContain('already in this room');
      s1Clone.disconnect();

      // Second player joins and both ready up
      const joinedPromise = waitForEvent(s1, 'room:updated', (r) => r.players.length === 2);
      s2.emit('room:join', { roomId: created.roomId, robotId: 'r2', robotName: 'Beta' });
      await joinedPromise;

      const runningPromise = waitForEvent(s1, 'room:updated', (r) => r.status === 'running');
      s1.emit('room:ready', { roomId: created.roomId, ready: true });
      s2.emit('room:ready', { roomId: created.roomId, ready: true });
      await runningPromise;

      // Leaving mid-match awards forfeit win + ELO/XP to opponent
      const finishedPromise = waitForEvent(s1, 'match:finished');
      s2.emit('room:leave', { roomId: created.roomId });
      const finished = await finishedPromise;
      expect(finished.winnerIndex).toBe(0);
      expect(finished.rewards).toBeTruthy();
      expect(finished.eloDeltas).toBeTruthy();
    } finally {
      s1.disconnect();
      s2.disconnect();
    }
  }, 15000);

  it('supports public room listing, room:settings layout updates, room:chat, and strips untrusted client stats', async () => {
    const s1 = await connectSocket(token1);
    const s2 = await connectSocket(token2);

    try {
      const createdPromise = waitForEvent(s1, 'room:updated');
      s1.emit('room:create', {
        robotId: 'unknown_bot',
        robotName: 'Spoofed',
        chassis: 'tank',
        speed: 999,
        durability: 999,
        stability: 999,
        mode: 'last_standing',
        layout: 'open_pit',
        environment: 'cryo_vault',
      });
      const created = await createdPromise;
      expect(created.layout).toBe('open_pit');
      expect(created.environment).toBe('cryo_vault');
      // Client-supplied stat overrides (durability: 999 -> ~531 HP) must be ignored when robot isn't owned in DB
      expect(created.players[0].hp).toBeGreaterThan(50);
      expect(created.players[0].hp).toBeLessThan(200);

      const listedPromise = waitForEvent(s2, 'rooms:listed');
      s2.emit('rooms:list');
      const listed = await listedPromise;
      expect(Array.isArray(listed)).toBe(true);
      expect(
        listed.some((r: any) => r.roomId === created.roomId && r.layout === 'open_pit' && r.environment === 'cryo_vault')
      ).toBe(true);

      const settingsPromise = waitForEvent(
        s1,
        'room:updated',
        (r) => r.layout === 'hazard_cross' && r.mode === 'sumo' && r.environment === 'orbital_deck'
      );
      s1.emit('room:settings', { roomId: created.roomId, mode: 'sumo', layout: 'hazard_cross', environment: 'orbital_deck' });
      const updated = await settingsPromise;
      expect(updated.layout).toBe('hazard_cross');
      expect(updated.mode).toBe('sumo');
      expect(updated.environment).toBe('orbital_deck');

      const joinedPromise = waitForEvent(s2, 'room:updated', (r) => r.players.length === 2);
      s2.emit('room:join', { roomId: created.roomId, robotId: 'r2', robotName: 'Guest' });
      await joinedPromise;

      const chatPromise = waitForEvent(
        s2,
        'room:updated',
        (r) => Array.isArray(r.logs) && r.logs.some((l: string) => l.includes('Good luck!'))
      );
      s1.emit('room:chat', { roomId: created.roomId, text: 'Good luck!' });
      const chatRoom = await chatPromise;
      expect(chatRoom.logs.some((l: string) => l.includes('Good luck!'))).toBe(true);

      // Non-host cannot modify arena settings
      const settingsErrPromise = waitForEvent(s2, 'room:error');
      s2.emit('room:settings', { roomId: created.roomId, mode: 'last_standing' });
      const settingsErr = await settingsErrPromise;
      expect(settingsErr.message).toContain('host');

      s1.emit('room:leave', { roomId: created.roomId });
      s2.emit('room:leave', { roomId: created.roomId });
    } finally {
      s1.disconnect();
      s2.disconnect();
    }
  }, 15000);

  it('prevents spectators from posting to room chat and rejects invalid payloads', async () => {
    const u3 = await registerUser(`spec_${Date.now()}`);
    const host = await connectSocket(token1);
    const spec = await connectSocket(u3.token);

    try {
      const createdPromise = waitForEvent(host, 'room:updated');
      host.emit('room:create', { robotId: 'r1', robotName: 'Host', mode: 'last_standing' });
      const created = await createdPromise;

      const spectatedPromise = waitForEvent(host, 'room:updated', (r) => (r.spectatorCount || 0) === 1);
      spec.emit('room:spectate', { roomId: created.roomId });
      await spectatedPromise;

      const chatErrPromise = waitForEvent(spec, 'room:error');
      spec.emit('room:chat', { roomId: created.roomId, text: 'I should not be able to chat' });
      const chatErr = await chatErrPromise;
      expect(chatErr.message).toContain('participants');

      const badCreateErr = waitForEvent(host, 'room:error');
      host.emit('room:create', 'not-an-object');
      const err = await badCreateErr;
      expect(err.message).toContain('Invalid');

      host.emit('room:leave', { roomId: created.roomId });
    } finally {
      host.disconnect();
      spec.disconnect();
    }
  }, 15000);
});
