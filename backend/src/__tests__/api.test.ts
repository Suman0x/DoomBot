import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import http from 'http';
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import type { Server as SocketServer } from 'socket.io';

const TEST_DB_FILE = path.join(os.tmpdir(), `doombot-test-${Date.now()}.json`);
process.env.DOOMBOT_DATA_PATH = TEST_DB_FILE;
process.env.DOOMBOT_DATA_FILE = TEST_DB_FILE;
process.env.MONGODB_URI = '';

const originalFetch = globalThis.fetch.bind(globalThis);
let server: http.Server;
let io: SocketServer;
let baseUrl: string;
let authToken = '';
let secondUserToken = '';
let createdRobotId = '';
let privateRobotId = '';
let externalFetchCalls: string[] = [];

beforeAll(async () => {
  // Block accidental outbound network calls (e.g., live Gemini / OpenAI / Google APIs)
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    if (urlStr.startsWith('http://127.0.0.1') || urlStr.startsWith('http://localhost')) {
      return originalFetch(input, init);
    }
    externalFetchCalls.push(urlStr);
    return new Response(JSON.stringify({ error: 'Mocked external call in tests' }), {
      status: 503,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as typeof fetch;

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
});

afterAll(async () => {
  globalThis.fetch = originalFetch;
  await new Promise<void>((resolve) => io.close(() => resolve()));
  if (server.listening) {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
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

  it('analyzes studio Blockly code and post-match battle telemetry', async () => {
    const studioRes = await fetch(`${baseUrl}/api/studio/analyze`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({
        code: 'when start -> forever { chaseEnemy(90); strike(); }',
        warnings: [],
        robotId: createdRobotId,
      }),
    });
    expect(studioRes.status).toBe(200);
    const studioData = await studioRes.json();
    expect(typeof studioData.explanation).toBe('string');
    expect(Array.isArray(studioData.tips)).toBe(true);
    expect(typeof studioData.improvedPrompt).toBe('string');

    const battleRes = await fetch(`${baseUrl}/api/battle/analyze`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({
        winner: 'player',
        mode: 'sumo',
        environment: 'cryo_vault',
        playerScore: 420,
        opponentScore: 120,
        opponentName: 'Ironclad',
        telemetry: { damageDealt: 65, damageTaken: 28, peakSpeed: 290, energyEfficiency: 84 },
        robotId: createdRobotId,
      }),
    });
    expect(battleRes.status).toBe(200);
    const battleData = await battleRes.json();
    expect(typeof battleData.headline).toBe('string');
    expect(typeof battleData.analysis).toBe('string');
    expect(Array.isArray(battleData.upgrades)).toBe(true);
  });

  it('rejects unauthorized requests with 401', async () => {
    const meRes = await fetch(`${baseUrl}/api/auth/me`);
    expect(meRes.status).toBe(401);

    const robotsRes = await fetch(`${baseUrl}/api/robots`);
    expect(robotsRes.status).toBe(401);

    const aiRes = await fetch(`${baseUrl}/api/studio/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: 'when start -> stop' }),
    });
    expect(aiRes.status).toBe(401);

    const badTokenRes = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: 'Bearer not-a-real-jwt' },
    });
    expect(badTokenRes.status).toBe(401);
  });

  it('blocks access to another user private robot across read, like, clone, profile, AI, and submissions', async () => {
    // Register second user
    const suffix = `${Date.now()}_b`;
    const reg2 = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: `priv_${suffix}`,
        email: `priv_${suffix}@doombot.test`,
        password: 'Password123!',
      }),
    });
    expect(reg2.status).toBe(201);
    secondUserToken = (await reg2.json()).token;

    // First user creates a private robot
    const privRes = await fetch(`${baseUrl}/api/robots`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({
        name: 'Secret Prototype',
        description: 'Private blueprint',
        chassisType: 'body_basic',
        components: [],
        isPublished: false,
      }),
    });
    expect(privRes.status).toBe(201);
    privateRobotId = (await privRes.json()).robot.id;

    const getRes = await fetch(`${baseUrl}/api/robots/${privateRobotId}`, {
      headers: { Authorization: `Bearer ${secondUserToken}` },
    });
    expect(getRes.status).toBe(403);

    const likeRes = await fetch(`${baseUrl}/api/robots/${privateRobotId}/like`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${secondUserToken}` },
    });
    expect(likeRes.status).toBe(403);

    const cloneRes = await fetch(`${baseUrl}/api/robots/${privateRobotId}/clone`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${secondUserToken}` },
    });
    expect(cloneRes.status).toBe(403);

    const chRes = await fetch(`${baseUrl}/api/challenges/submit`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${secondUserToken}`,
      },
      body: JSON.stringify({
        robotId: privateRobotId,
        challengeId: 'challenge_first_movement',
        completed: true,
        timeSec: 5,
        distancePx: 500,
        collisions: 0,
        batteryUsedPct: 10,
        efficiencyScore: 90,
      }),
    });
    expect(chRes.status).toBe(403);

    const btRes = await fetch(`${baseUrl}/api/battles/submit`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${secondUserToken}`,
      },
      body: JSON.stringify({
        mode: 'last_standing',
        playerRobotId: privateRobotId,
        opponentName: 'Rival',
        isMultiplayer: false,
        winner: 'player',
        playerScore: 100,
        opponentScore: 50,
        playerHealthRemaining: 80,
        durationSec: 20,
        logs: [],
      }),
    });
    expect(btRes.status).toBe(403);

    const profileRes = await fetch(`${baseUrl}/api/auth/profile`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${secondUserToken}`,
      },
      body: JSON.stringify({ featuredRobotId: privateRobotId }),
    });
    expect(profileRes.status).toBe(403);

    const aiRes = await fetch(`${baseUrl}/api/assistant`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${secondUserToken}`,
      },
      body: JSON.stringify({ prompt: 'diagnose my robot', robotId: privateRobotId }),
    });
    expect(aiRes.status).toBe(403);
  });

  it('dedupes compile XP so +15 XP is only awarded once per robot', async () => {
    const programPayload = {
      program: {
        workspaceJson: { blocks: { languageVersion: 0, blocks: [] } },
        compiled: {
          version: 1,
          onStart: [{ id: 's1', type: 'MOVE_FORWARD', speed: 80 }],
          onObstacle: [],
          onLowBattery: [],
          variables: [],
          blockCount: 1,
        },
      },
    };

    const meBefore = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${authToken}` },
    });
    const xpBefore = (await meBefore.json()).user.xp;

    const firstCompile = await fetch(`${baseUrl}/api/robots/${privateRobotId}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify(programPayload),
    });
    expect(firstCompile.status).toBe(200);
    const firstData = await firstCompile.json();
    expect(firstData.gamification).not.toBeNull();
    const xpAfterFirst = firstData.gamification.user.xp;
    expect(xpAfterFirst).toBeGreaterThanOrEqual(xpBefore + 15);

    const secondCompile = await fetch(`${baseUrl}/api/robots/${privateRobotId}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify(programPayload),
    });
    expect(secondCompile.status).toBe(200);
    const secondData = await secondCompile.json();
    expect(secondData.gamification).toBeNull();

    const meAfter = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${authToken}` },
    });
    expect((await meAfter.json()).user.xp).toBe(xpAfterFirst);
  });

  it('verifies legacy PBKDF2 password hashes asynchronously on login', async () => {
    const { dataStore } = await import('../services/dataStore');
    const salt = crypto.randomBytes(16).toString('hex');
    const password = 'LegacyPassword!2026';
    const derived = crypto.pbkdf2Sync(password, Buffer.from(salt, 'hex'), 10000, 32, 'sha256').toString('hex');
    const email = `pbkdf2_${Date.now()}@doombot.test`;
    await dataStore.createUser({
      username: `pbkdf2_${Date.now()}`,
      email,
      passwordHash: `pbkdf2_sha256$10000$${salt}$${derived}`,
    });

    const badRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password: 'WrongPassword1!' }),
    });
    expect(badRes.status).toBe(401);

    const okRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    expect(okRes.status).toBe(200);
    const okData = await okRes.json();
    expect(okData.token).toBeTruthy();
  });

  it('rejects malformed payloads and overlong AI inputs with 400', async () => {
    const badReg = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'a', email: 'not-an-email', password: '123' }),
    });
    expect(badReg.status).toBe(400);

    const badRobot = await fetch(`${baseUrl}/api/robots`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({ name: '', chassisType: 'body_basic', components: 'invalid' }),
    });
    expect(badRobot.status).toBe(400);

    const longPrompt = await fetch(`${baseUrl}/api/assistant`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({ prompt: 'x'.repeat(1300) }),
    });
    expect(longPrompt.status).toBe(400);

    const longCode = await fetch(`${baseUrl}/api/studio/analyze`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({ code: 'a'.repeat(8100), warnings: [] }),
    });
    expect(longCode.status).toBe(400);

    const badTelemetry = await fetch(`${baseUrl}/api/battle/analyze`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({
        winner: 'player',
        telemetry: { energyEfficiency: 150 },
      }),
    });
    expect(badTelemetry.status).toBe(400);
  });
});
