import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import http from 'http';
import fs from 'fs';
import os from 'os';
import path from 'path';

const TEST_DB_FILE = path.join(os.tmpdir(), `doombot-test-${Date.now()}.json`);
process.env.DOOMBOT_DATA_FILE = TEST_DB_FILE;
process.env.MONGODB_URI = '';

let server: http.Server;
let baseUrl: string;
let authToken = '';
let createdRobotId = '';

beforeAll(async () => {
  const { createAppServer } = await import('../index');
  const appServer = await createAppServer();
  server = appServer.server;
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (addr && typeof addr === 'object') {
        baseUrl = `http://127.0.0.1:${addr.port}`;
      }
      resolve();
    });
  });
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  if (fs.existsSync(TEST_DB_FILE)) {
    fs.unlinkSync(TEST_DB_FILE);
  }
});

describe('DoomBot Backend API', () => {
  it('responds to health check', async () => {
    const res = await fetch(`${baseUrl}/api/health`);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.status).toBe('ok');
  });

  it('registers a new user and logs in', async () => {
    const suffix = Date.now();
    const res = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: `eng_${suffix}`,
        email: `eng_${suffix}@doombot.test`,
        password: 'Password123!',
      }),
    });
    expect(res.status).toBe(201);
    const data = await res.json();
    expect(data.token).toBeTruthy();
    expect(data.user.rank).toBe('Rookie Engineer');
    authToken = data.token;
  });

  it('creates, updates, publishes, and fetches a robot with dynamic stats', async () => {
    const createRes = await fetch(`${baseUrl}/api/robots`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({
        name: 'Test Rover Alpha',
        description: 'Automated test rig',
        chassisType: 'body_racing',
        components: [
          { instanceId: 'w1', componentId: 'move_turbo_motor', slotId: 'slot_wl', x: -54, y: 12, rotation: 0 },
          { instanceId: 'w2', componentId: 'move_turbo_motor', slotId: 'slot_wr', x: 54, y: 12, rotation: 0 },
          { instanceId: 's1', componentId: 'sensor_ultrasonic', slotId: 'slot_front', x: 0, y: -72, rotation: 0 },
        ],
        isPublished: true,
      }),
    });
    expect(createRes.status).toBe(201);
    const created = await createRes.json();
    expect(created.robot.stats.speed).toBeGreaterThan(50);
    expect(created.robot.stats.sensorRange).toBeGreaterThan(150);
    createdRobotId = created.robot.id;

    const exploreRes = await fetch(`${baseUrl}/api/robots/explore`);
    expect(exploreRes.status).toBe(200);
    const explore = await exploreRes.json();
    expect(explore.robots.some((r: any) => r.id === createdRobotId)).toBe(true);
  });

  it('submits a challenge result, awards XP, and updates leaderboards', async () => {
    const res = await fetch(`${baseUrl}/api/challenges/submit`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({
        robotId: createdRobotId,
        challengeId: 'challenge_first_movement',
        completed: true,
        timeSec: 5.2,
        distancePx: 620,
        collisions: 0,
        batteryUsedPct: 11,
        efficiencyScore: 92,
      }),
    });
    expect(res.status).toBe(201);
    const data = await res.json();
    expect(data.result.xpEarned).toBeGreaterThan(100);
    expect(data.gamification.user.xp).toBeGreaterThan(150);

    const lbRes = await fetch(`${baseUrl}/api/leaderboards`);
    expect(lbRes.status).toBe(200);
    const lb = await lbRes.json();
    expect(lb.global.length).toBeGreaterThan(0);
  });

  it('exposes auth provider discovery and rejects empty google auth payload', async () => {
    const provRes = await fetch(`${baseUrl}/api/auth/providers`);
    expect(provRes.status).toBe(200);
    const prov = await provRes.json();
    expect(typeof prov.googleEnabled).toBe('boolean');
    expect(typeof prov.googleClientId).toBe('string');

    const badGoogleRes = await fetch(`${baseUrl}/api/auth/google`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    expect(badGoogleRes.status).toBe(400);
  });
});
