import { changePasswordSchema, COMPONENT_CATALOG, googleAuthSchema, loginSchema, registerSchema, updateProfileSchema } from '@doombot/shared';
import type { ApiContext } from '../types';
import { hashPassword, isLegacyBcryptHash, resolveJwtSecret, signJwt, verifyPassword } from '../crypto';
import { HttpError, jsonResponse, readJsonBody } from '../http';
import { ensureStarterSeed, mapMongoRobot, mapMongoUser, sanitizeUser, toObjectId } from '../mongo';

const GOOGLE_OAUTH_TIMEOUT_MS = 8000;

function getJwtSecret(ctx: ApiContext): string {
  return resolveJwtSecret(ctx.env.JWT_SECRET, ctx.request.url);
}

export async function handleRegister(ctx: ApiContext): Promise<Response> {
  const body = await readJsonBody(ctx.request);
  const parsed = registerSchema.parse(body);
  const jwtSecret = getJwtSecret(ctx);

  await ensureStarterSeed(ctx.db, ctx.env);
  const usersCol = ctx.db.collection('users');

  const email = parsed.email.toLowerCase().trim();
  const username = parsed.username.trim();

  const existingEmail = await usersCol.findOne({ email });
  if (existingEmail) {
    throw new HttpError(409, 'An account with this email already exists');
  }

  const escapedUsername = username.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const existingUsername = await usersCol.findOne({ username: new RegExp(`^${escapedUsername}$`, 'i') });
  if (existingUsername) {
    throw new HttpError(409, 'This username is already taken');
  }

  const passwordHash = await hashPassword(parsed.password);
  const level1Components = COMPONENT_CATALOG.filter((c) => c.unlockLevel <= 1).map((c) => c.id);
  const now = new Date();

  const insertDoc = {
    username,
    email,
    passwordHash,
    avatarColor: '#A3E635',
    avatarIcon: parsed.avatarIcon || 'initials',
    featuredRobotId: '',
    bio: 'Robotics engineer building autonomous machines.',
    xp: 0,
    level: 1,
    rank: 'Rookie Engineer' as const,
    elo: 1000,
    unlockedComponents: level1Components,
    achievements: [] as string[],
    stats: {
      totalRobots: 0,
      challengesCompleted: 0,
      battleVictories: 0,
      simulationMinutes: 0,
      bestEfficiency: 0,
    },
    createdAt: now,
    updatedAt: now,
  };

  const result = await usersCol.insertOne(insertDoc);
  const created = sanitizeUser(mapMongoUser({ ...insertDoc, _id: result.insertedId }));
  const token = await signJwt({ userId: created.id, username: created.username }, jwtSecret, ctx.env.JWT_EXPIRES_IN);
  return jsonResponse({ token, user: created }, 201);
}

export async function handleLogin(ctx: ApiContext): Promise<Response> {
  const body = await readJsonBody(ctx.request);
  const parsed = loginSchema.parse(body);
  const jwtSecret = getJwtSecret(ctx);

  await ensureStarterSeed(ctx.db, ctx.env);
  const usersCol = ctx.db.collection('users');

  const email = parsed.email.toLowerCase().trim();
  const doc = await usersCol.findOne({ email });
  if (!doc) {
    throw new HttpError(401, 'Invalid email or password');
  }
  if (doc.isSuspended) {
    throw new HttpError(403, 'This account has been suspended by an administrator.');
  }

  const user = mapMongoUser(doc);
  const valid = await verifyPassword(parsed.password, user.passwordHash);
  if (!valid) {
    throw new HttpError(401, 'Invalid email or password');
  }

  // Seamlessly migrate legacy bcrypt accounts to native Web Crypto PBKDF2-SHA256 on successful sign-in.
  if (isLegacyBcryptHash(user.passwordHash)) {
    const migratedHash = await hashPassword(parsed.password);
    await usersCol.updateOne(
      { _id: doc._id },
      { $set: { passwordHash: migratedHash, updatedAt: new Date() } }
    );
    user.passwordHash = migratedHash;
  }

  const token = await signJwt({ userId: user.id, username: user.username }, jwtSecret, ctx.env.JWT_EXPIRES_IN);
  return jsonResponse({ token, user: sanitizeUser(user) });
}

function deriveGoogleUsername(email: string, name?: string): string {
  const base = (name || email.split('@')[0] || 'pilot')
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 18);
  return base.length >= 3 ? base : `pilot_${base || 'bot'}`;
}

export async function handleGoogleAuth(ctx: ApiContext): Promise<Response> {
  const body = await readJsonBody(ctx.request);
  const parsed = googleAuthSchema.parse(body);
  const jwtSecret = getJwtSecret(ctx);
  const expectedClientId = ctx.env.GOOGLE_CLIENT_ID?.trim() || '';
  if (!expectedClientId) {
    throw new HttpError(503, 'Google sign-in is not configured on this server');
  }

  let profile: { sub: string; email: string; name?: string } | null = null;
  if (parsed.credential) {
    const res = await fetch(
      `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(parsed.credential)}`,
      { signal: AbortSignal.timeout(GOOGLE_OAUTH_TIMEOUT_MS) }
    );
    if (res.ok) {
      const info = (await res.json()) as {
        sub?: string;
        email?: string;
        email_verified?: string | boolean;
        name?: string;
        aud?: string;
      };
      if (
        info.sub &&
        info.email &&
        (info.email_verified === true || info.email_verified === 'true') &&
        info.aud === expectedClientId
      ) {
        profile = { sub: info.sub, email: info.email.toLowerCase().trim(), name: info.name };
      }
    }
  } else if (parsed.accessToken) {
    const tokenInfoRes = await fetch(
      `https://oauth2.googleapis.com/tokeninfo?access_token=${encodeURIComponent(parsed.accessToken)}`,
      { signal: AbortSignal.timeout(GOOGLE_OAUTH_TIMEOUT_MS) }
    );
    if (tokenInfoRes.ok) {
      const tokenInfo = (await tokenInfoRes.json()) as { aud?: string };
      if (tokenInfo.aud === expectedClientId) {
        const res = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
          headers: { Authorization: `Bearer ${parsed.accessToken}` },
          signal: AbortSignal.timeout(GOOGLE_OAUTH_TIMEOUT_MS),
        });
        if (res.ok) {
          const info = (await res.json()) as { sub?: string; email?: string; email_verified?: boolean; name?: string };
          if (info.sub && info.email && info.email_verified === true) {
            profile = { sub: info.sub, email: info.email.toLowerCase().trim(), name: info.name };
          }
        }
      }
    }
  }

  if (!profile) {
    throw new HttpError(401, 'Invalid or unverified Google credentials');
  }

  await ensureStarterSeed(ctx.db, ctx.env);
  const usersCol = ctx.db.collection('users');
  const existingDoc = await usersCol.findOne({ email: profile.email });

  if (existingDoc) {
    if (existingDoc.isSuspended) {
      throw new HttpError(403, 'This account has been suspended by an administrator.');
    }
    const existing = mapMongoUser(existingDoc);
    if (existingDoc.googleId && String(existingDoc.googleId) !== profile.sub) {
      throw new HttpError(403, 'Google account does not match the linked account for this email');
    }
    if (profile.sub && !existingDoc.googleId) {
      await usersCol.updateOne(
        { _id: existingDoc._id, $or: [{ googleId: { $exists: false } }, { googleId: '' }] },
        { $set: { googleId: profile.sub, updatedAt: new Date() } }
      );
    }
    const token = await signJwt({ userId: existing.id, username: existing.username }, jwtSecret, ctx.env.JWT_EXPIRES_IN);
    return jsonResponse({ token, user: sanitizeUser(existing) });
  }

  let username = deriveGoogleUsername(profile.email, profile.name);
  const escaped = username.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  if (await usersCol.findOne({ username: new RegExp(`^${escaped}$`, 'i') })) {
    username = `${username.slice(0, 17)}_${crypto.randomUUID().slice(0, 4)}`;
  }

  const level1Components = COMPONENT_CATALOG.filter((c) => c.unlockLevel <= 1).map((c) => c.id);
  const now = new Date();
  const insertDoc = {
    username,
    email: profile.email,
    googleId: profile.sub,
    passwordHash: `google_oauth$${crypto.randomUUID()}`,
    avatarColor: '#A3E635',
    avatarIcon: parsed.avatarIcon || 'initials',
    featuredRobotId: '',
    bio: 'Robotics engineer building autonomous machines.',
    xp: 0,
    level: 1,
    rank: 'Rookie Engineer' as const,
    elo: 1000,
    unlockedComponents: level1Components,
    achievements: [] as string[],
    stats: {
      totalRobots: 0,
      challengesCompleted: 0,
      battleVictories: 0,
      simulationMinutes: 0,
      bestEfficiency: 0,
    },
    createdAt: now,
    updatedAt: now,
  };
  const result = await usersCol.insertOne(insertDoc);
  const created = sanitizeUser(mapMongoUser({ ...insertDoc, _id: result.insertedId }));
  const googleToken = await signJwt({ userId: created.id, username: created.username }, jwtSecret, ctx.env.JWT_EXPIRES_IN);
  return jsonResponse({ token: googleToken, user: created }, 201);
}

export async function handleGetMe(ctx: ApiContext): Promise<Response> {
  if (!ctx.userId) throw new HttpError(401, 'Unauthorized');
  const oid = toObjectId(ctx.userId);
  if (!oid) throw new HttpError(401, 'Unauthorized');

  const doc = await ctx.db.collection('users').findOne({ _id: oid });
  if (!doc) throw new HttpError(404, 'User not found');
  if (doc.isSuspended) {
    throw new HttpError(403, 'This account has been suspended by an administrator.');
  }
  return jsonResponse({ user: sanitizeUser(mapMongoUser(doc)) });
}

export async function handleUpdateProfile(ctx: ApiContext): Promise<Response> {
  if (!ctx.userId) throw new HttpError(401, 'Unauthorized');
  const oid = toObjectId(ctx.userId);
  if (!oid) throw new HttpError(401, 'Unauthorized');

  const body = await readJsonBody(ctx.request);
  const parsed = updateProfileSchema.parse(body);
  const patch: Record<string, unknown> = { updatedAt: new Date() };
  if (typeof parsed.bio === 'string') patch.bio = parsed.bio;
  if (typeof parsed.avatarColor === 'string') patch.avatarColor = parsed.avatarColor;
  if (typeof parsed.avatarIcon === 'string') patch.avatarIcon = parsed.avatarIcon;
  if (typeof parsed.featuredRobotId === 'string') {
    if (parsed.featuredRobotId === '') {
      patch.featuredRobotId = '';
    } else {
      const robotOid = toObjectId(parsed.featuredRobotId);
      if (!robotOid) {
        throw new HttpError(400, 'Invalid featured robot ID');
      }
      const ownedRobot = await ctx.db.collection('robots').findOne({ _id: robotOid, ownerId: ctx.userId });
      if (!ownedRobot) {
        throw new HttpError(403, 'Featured robot must belong to your account');
      }
      patch.featuredRobotId = parsed.featuredRobotId;
    }
  }
  if (typeof parsed.username === 'string') {
    const escaped = parsed.username.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const taken = await ctx.db.collection('users').findOne({ username: new RegExp(`^${escaped}$`, 'i') });
    if (taken && String(taken._id) !== ctx.userId) {
      throw new HttpError(409, 'Username already taken');
    }
    patch.username = parsed.username;
  }

  const updated = await ctx.db
    .collection('users')
    .findOneAndUpdate({ _id: oid }, { $set: patch }, { returnDocument: 'after' });
  if (!updated) throw new HttpError(404, 'User not found');
  if (typeof patch.username === 'string') {
    await ctx.db.collection('robots').updateMany({ ownerId: ctx.userId }, { $set: { ownerUsername: patch.username } });
  }
  return jsonResponse({ user: sanitizeUser(mapMongoUser(updated)) });
}

export async function handleChangePassword(ctx: ApiContext): Promise<Response> {
  if (!ctx.userId) throw new HttpError(401, 'Unauthorized');
  const oid = toObjectId(ctx.userId);
  if (!oid) throw new HttpError(401, 'Unauthorized');

  const body = await readJsonBody(ctx.request);
  const parsed = changePasswordSchema.parse(body);
  const doc = await ctx.db.collection('users').findOne({ _id: oid });
  if (!doc) throw new HttpError(404, 'User not found');

  const user = mapMongoUser(doc);
  const valid = await verifyPassword(parsed.currentPassword, user.passwordHash);
  if (!valid) throw new HttpError(401, 'Current password is incorrect');

  const passwordHash = await hashPassword(parsed.newPassword);
  await ctx.db.collection('users').updateOne({ _id: oid }, { $set: { passwordHash, updatedAt: new Date() } });
  return jsonResponse({ updated: true });
}

export async function handleGetPublicProfile(ctx: ApiContext, username: string): Promise<Response> {
  await ensureStarterSeed(ctx.db, ctx.env);
  const escaped = decodeURIComponent(username).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const doc = await ctx.db.collection('users').findOne({ username: new RegExp(`^${escaped}$`, 'i') });
  if (!doc) throw new HttpError(404, 'Engineer not found');
  const user = mapMongoUser(doc);
  const [robotDocs, battleDocs] = await Promise.all([
    ctx.db.collection('robots').find({ isPublished: true, ownerId: user.id }).sort({ likes: -1 }).toArray(),
    ctx.db.collection('battles').find({ playerUserId: user.id }).sort({ createdAt: -1 }).limit(6).toArray(),
  ]);
  const robots = robotDocs.map(mapMongoRobot);
  const featuredRobot =
    (user.featuredRobotId ? robots.find((r) => r.id === user.featuredRobotId) : null) || robots[0] || null;
  const { email: _email, ...publicUser } = sanitizeUser(user);
  return jsonResponse({
    profile: publicUser,
    robots,
    featuredRobot,
    recentBattles: battleDocs.map((d) => ({ ...d, id: String(d._id), createdAt: new Date(d.createdAt).toISOString() })),
  });
}
