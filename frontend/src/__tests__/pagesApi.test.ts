import { describe, it, expect } from 'vitest';
import bcrypt from 'bcryptjs';
import { hashPassword, isLegacyBcryptHash, signJwt, verifyJwt, verifyPassword } from '../../functions/_lib/crypto';
import {
  handleChangePassword,
  handleGetMe,
  handleGetPublicProfile,
  handleGoogleAuth,
  handleLogin,
  handleRegister,
  handleUpdateProfile,
} from '../../functions/_lib/handlers/auth';
import { handleApiError } from '../../functions/_lib/http';
import type { ApiContext } from '../../functions/_lib/types';

function createMockDb() {
  const collections = new Map<string, Array<Record<string, any>>>();
  let seq = 1;

  const getDocs = (name: string) => {
    if (!collections.has(name)) collections.set(name, []);
    return collections.get(name)!;
  };

  const matches = (doc: Record<string, any>, filter: Record<string, any>) =>
    Object.entries(filter).every(([key, val]) => {
      const target = doc[key];
      if (val instanceof RegExp) return typeof target === 'string' && val.test(target);
      if (val && typeof val === 'object' && typeof val.toHexString === 'function') {
        return String(target) === val.toHexString();
      }
      return String(target) === String(val);
    });

  return {
    collection(name: string) {
      return {
        async countDocuments() {
          return getDocs(name).length;
        },
        async findOne(filter: Record<string, any>) {
          return getDocs(name).find((d) => matches(d, filter)) || null;
        },
        async insertOne(doc: Record<string, any>) {
          const id = (seq++).toString(16).padStart(24, '0');
          const stored = { ...doc, _id: id };
          getDocs(name).push(stored);
          return { insertedId: id };
        },
        async insertMany(docs: Array<Record<string, any>>) {
          const insertedIds: Record<number, string> = {};
          docs.forEach((doc, idx) => {
            const id = (seq++).toString(16).padStart(24, '0');
            getDocs(name).push({ ...doc, _id: id });
            insertedIds[idx] = id;
          });
          return { insertedIds };
        },
        async findOneAndUpdate(filter: Record<string, any>, update: { $set?: Record<string, any> }) {
          const doc = getDocs(name).find((d) => matches(d, filter));
          if (!doc) return null;
          if (update.$set) Object.assign(doc, update.$set);
          return doc;
        },
        async updateOne(filter: Record<string, any>, update: { $set?: Record<string, any> }) {
          const doc = getDocs(name).find((d) => matches(d, filter));
          if (doc && update.$set) Object.assign(doc, update.$set);
          return { modifiedCount: doc ? 1 : 0 };
        },
        async updateMany(filter: Record<string, any>, update: { $set?: Record<string, any> }) {
          let count = 0;
          for (const doc of getDocs(name)) {
            if (matches(doc, filter) && update.$set) {
              Object.assign(doc, update.$set);
              count += 1;
            }
          }
          return { modifiedCount: count };
        },
        find(filter: Record<string, any> = {}) {
          const filtered = getDocs(name).filter((d) => matches(d, filter));
          return {
            sort() {
              return this;
            },
            limit() {
              return this;
            },
            async toArray() {
              return filtered;
            },
          };
        },
      };
    },
  };
}

describe('Cloudflare Pages Functions auth & crypto', () => {
  it('hashes and verifies passwords with PBKDF2-SHA256 and signs/verifies HS256 JWTs', async () => {
    const hash = await hashPassword('DoomBot!2026');
    expect(hash.startsWith('pbkdf2_sha256$')).toBe(true);
    expect(await verifyPassword('DoomBot!2026', hash)).toBe(true);
    expect(await verifyPassword('wrong-password', hash)).toBe(false);

    const token = await signJwt({ userId: '000000000000000000000001', username: 'pilot' }, 'test-secret', '7d');
    const claims = await verifyJwt(token, 'test-secret');
    expect(claims).toEqual({ userId: '000000000000000000000001', username: 'pilot' });
    expect(await verifyJwt(token, 'wrong-secret')).toBeNull();
  });

  it('registers a user in MongoDB collection, rejects duplicates, logs in, and resolves /auth/me', async () => {
    const db = createMockDb() as unknown as ApiContext['db'];
    const secret = 'test-jwt-secret-with-at-least-32-chars-012345';
    const env = { JWT_SECRET: secret, JWT_EXPIRES_IN: '7d' };

    const regRes = await handleRegister({
      request: new Request('https://doombot.pages.dev/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: 'cloud_pilot',
          email: 'CloudPilot@Example.com',
          password: 'Password123!',
          avatarIcon: 'img_hacker',
        }),
      }),
      env,
      db,
      userId: null,
      params: {},
    });
    expect(regRes.status).toBe(201);
    const regBody = (await regRes.json()) as { token: string; user: { id: string; email: string; username: string; avatarIcon?: string } };
    expect(regBody.token).toBeTruthy();
    expect(regBody.user.email).toBe('cloudpilot@example.com');
    expect(regBody.user.username).toBe('cloud_pilot');
    expect(regBody.user.avatarIcon).toBe('img_hacker');

    await expect(
      handleRegister({
        request: new Request('https://doombot.pages.dev/api/auth/register', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            username: 'other_user',
            email: 'cloudpilot@example.com',
            password: 'Password123!',
          }),
        }),
        env,
        db,
        userId: null,
        params: {},
      })
    ).rejects.toMatchObject({ status: 409 });

    const loginRes = await handleLogin({
      request: new Request('https://doombot.pages.dev/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'cloudpilot@example.com',
          password: 'Password123!',
        }),
      }),
      env,
      db,
      userId: null,
      params: {},
    });
    expect(loginRes.status).toBe(200);
    const loginBody = (await loginRes.json()) as { token: string };
    const claims = await verifyJwt(loginBody.token, secret);
    expect(claims?.userId).toBe(regBody.user.id);

    const meRes = await handleGetMe({
      request: new Request('https://doombot.pages.dev/api/auth/me'),
      env,
      db,
      userId: claims!.userId,
      params: {},
    });
    expect(meRes.status).toBe(200);
    const meBody = (await meRes.json()) as { user: { username: string } };
    expect(meBody.user.username).toBe('cloud_pilot');

    // Profile update + password change + public profile
    const updRes = await handleUpdateProfile({
      request: new Request('https://doombot.pages.dev/api/auth/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: 'cloud_ace',
          bio: 'Competitive sumo builder',
          avatarColor: '#60A5FA',
          avatarIcon: 'crown',
        }),
      }),
      env,
      db,
      userId: claims!.userId,
      params: {},
    });
    expect(updRes.status).toBe(200);
    const updBody = (await updRes.json()) as { user: { username: string; avatarIcon: string } };
    expect(updBody.user.username).toBe('cloud_ace');
    expect(updBody.user.avatarIcon).toBe('crown');

    const pwRes = await handleChangePassword({
      request: new Request('https://doombot.pages.dev/api/auth/change-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ currentPassword: 'Password123!', newPassword: 'NewPassword456!' }),
      }),
      env,
      db,
      userId: claims!.userId,
      params: {},
    });
    expect(pwRes.status).toBe(200);

    const pubRes = await handleGetPublicProfile(
      { request: new Request('https://doombot.pages.dev/api/users/cloud_ace'), env, db, userId: null, params: {} },
      'cloud_ace'
    );
    expect(pubRes.status).toBe(200);
    const pubBody = (await pubRes.json()) as { profile: { username: string; bio: string } };
    expect(pubBody.profile.username).toBe('cloud_ace');
    expect(pubBody.profile.bio).toBe('Competitive sumo builder');

    let caughtErr: unknown;
    try {
      await handleGoogleAuth({
        request: new Request('https://doombot.pages.dev/api/auth/google', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({}),
        }),
        env,
        db,
        userId: null,
        params: {},
      });
    } catch (err) {
      caughtErr = err;
    }
    const errRes = handleApiError(caughtErr);
    expect(errRes.status).toBe(400);
  });

  it('verifies legacy bcrypt hashes and auto-migrates them to PBKDF2-SHA256 on login', async () => {
    const db = createMockDb() as unknown as ApiContext['db'];
    const secret = 'test-jwt-secret-with-at-least-32-chars-012345';
    const env = { JWT_SECRET: secret, JWT_EXPIRES_IN: '7d' };
    const legacyHash = await bcrypt.hash('LegacyPass123!', 4);
    expect(isLegacyBcryptHash(legacyHash)).toBe(true);

    await db.collection('users').insertOne({
      username: 'legacy_pilot',
      email: 'legacy@example.com',
      passwordHash: legacyHash,
      avatarColor: '#648CFF',
      xp: 0,
      level: 1,
      rank: 'Rookie Engineer',
      unlockedComponents: [],
      achievements: [],
      stats: { totalRobots: 0, challengesCompleted: 0, battleVictories: 0, simulationMinutes: 0, bestEfficiency: 0 },
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    await expect(
      handleLogin({
        request: new Request('https://doombot.pages.dev/api/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: 'legacy@example.com', password: 'WrongPassword!' }),
        }),
        env,
        db,
        userId: null,
        params: {},
      })
    ).rejects.toMatchObject({ status: 401 });

    const loginRes = await handleLogin({
      request: new Request('https://doombot.pages.dev/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'legacy@example.com', password: 'LegacyPass123!' }),
      }),
      env,
      db,
      userId: null,
      params: {},
    });
    expect(loginRes.status).toBe(200);
    const body = (await loginRes.json()) as { token: string; user: { email: string } };
    expect(body.token).toBeTruthy();
    expect(body.user.email).toBe('legacy@example.com');

    const storedAfter = await db.collection('users').findOne({ email: 'legacy@example.com' });
    expect(String(storedAfter?.passwordHash).startsWith('pbkdf2_sha256$')).toBe(true);
    expect(await verifyPassword('LegacyPass123!', String(storedAfter?.passwordHash))).toBe(true);
  });

  it('rejects weak JWT secrets (<32 chars) in non-local environments', async () => {
    const db = createMockDb() as unknown as ApiContext['db'];
    await expect(
      handleRegister({
        request: new Request('https://doombot.pages.dev/api/auth/register', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            username: 'weak_secret_user',
            email: 'weak@example.com',
            password: 'Password123!',
          }),
        }),
        env: { JWT_SECRET: 'too-short', JWT_EXPIRES_IN: '7d' },
        db,
        userId: null,
        params: {},
      })
    ).rejects.toThrow(/at least 32 characters/i);
  });
});
