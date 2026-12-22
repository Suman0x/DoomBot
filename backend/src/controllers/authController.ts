import { Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import { promisify } from 'util';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { changePasswordSchema, googleAuthSchema, loginSchema, registerSchema, updateProfileSchema } from '@doombot/shared';
import { env } from '../config/env';
import { dataStore } from '../services/dataStore';
import { AuthRequest } from '../middleware/authMiddleware';

const pbkdf2Async = promisify(crypto.pbkdf2);
const PBKDF2_ITERATIONS = 100_000;

export async function hashPbkdf2Password(password: string): Promise<string> {
  const salt = crypto.randomBytes(16);
  const derived = await pbkdf2Async(password, salt, PBKDF2_ITERATIONS, 32, 'sha256');
  return `pbkdf2_sha256$${PBKDF2_ITERATIONS}$${salt.toString('hex')}$${derived.toString('hex')}`;
}

export async function verifyPbkdf2Hash(password: string, storedHash: string): Promise<boolean> {
  const parts = storedHash.split('$');
  if (parts.length !== 4 || parts[0] !== 'pbkdf2_sha256') return false;
  const iterations = Number(parts[1]);
  if (!Number.isFinite(iterations) || iterations < 1 || iterations > 2_000_000) return false;
  const salt = Buffer.from(parts[2], 'hex');
  const expected = Buffer.from(parts[3], 'hex');
  if (!salt.length || !expected.length) return false;
  const actual = await pbkdf2Async(password, salt, iterations, expected.length, 'sha256');
  return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
}

function signToken(userId: string, username: string): string {
  return jwt.sign({ userId, username }, env.JWT_SECRET, {
    algorithm: 'HS256',
    expiresIn: env.JWT_EXPIRES_IN as jwt.SignOptions['expiresIn'],
  });
}

export async function register(req: Request, res: Response, next: NextFunction) {
  try {
    const parsed = registerSchema.parse(req.body);

    const existingEmail = await dataStore.findUserByEmail(parsed.email);
    if (existingEmail) {
      return res.status(409).json({ message: 'An account with this email already exists' });
    }

    const existingUsername = await dataStore.findUserByUsername(parsed.username);
    if (existingUsername) {
      return res.status(409).json({ message: 'This username is already taken' });
    }

    const passwordHash = await hashPbkdf2Password(parsed.password);
    const user = await dataStore.createUser({
      username: parsed.username,
      email: parsed.email,
      passwordHash,
      avatarIcon: parsed.avatarIcon,
    });

    const token = signToken(user.id, user.username);
    res.status(201).json({ token, user });
  } catch (err) {
    next(err);
  }
}

export async function login(req: Request, res: Response, next: NextFunction) {
  try {
    const parsed = loginSchema.parse(req.body);
    const user = await dataStore.findUserByEmail(parsed.email);
    if (!user) {
      return res.status(401).json({ message: 'Invalid email or password' });
    }

    const valid = user.passwordHash.startsWith('pbkdf2_sha256$')
      ? await verifyPbkdf2Hash(parsed.password, user.passwordHash)
      : await bcrypt.compare(parsed.password, user.passwordHash);
    if (!valid) {
      return res.status(401).json({ message: 'Invalid email or password' });
    }

    // Migrate legacy bcrypt hashes to unified PBKDF2-SHA256 for compatibility with Cloudflare Pages.
    if (user.passwordHash.startsWith('$2')) {
      const migratedHash = await hashPbkdf2Password(parsed.password);
      await dataStore.updateUser(user.id, { passwordHash: migratedHash });
    }

    const token = signToken(user.id, user.username);
    res.json({ token, user: dataStore.sanitizeUser(user) });
  } catch (err) {
    next(err);
  }
}

function deriveGoogleUsername(email: string, name?: string): string {
  const base = (name || email.split('@')[0] || 'pilot')
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 18);
  return base.length >= 3 ? base : `pilot_${base || 'bot'}`;
}

async function verifyGooglePayload(input: { credential?: string; accessToken?: string }, expectedClientId: string) {
  if (!expectedClientId) return null;

  if (input.credential) {
    const res = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(input.credential)}`, {
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return null;
    const info = (await res.json()) as {
      sub?: string;
      email?: string;
      email_verified?: string | boolean;
      name?: string;
      aud?: string;
    };
    if (!info.sub || !info.email || (info.email_verified !== true && info.email_verified !== 'true')) return null;
    if (info.aud !== expectedClientId) return null;
    return { sub: info.sub, email: info.email.toLowerCase().trim(), name: info.name };
  }

  if (input.accessToken) {
    const tokenRes = await fetch(
      `https://oauth2.googleapis.com/tokeninfo?access_token=${encodeURIComponent(input.accessToken)}`,
      { signal: AbortSignal.timeout(8000) }
    );
    if (!tokenRes.ok) return null;
    const tokenInfo = (await tokenRes.json()) as { aud?: string; sub?: string };
    if (tokenInfo.aud !== expectedClientId) return null;

    const res = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
      headers: { Authorization: `Bearer ${input.accessToken}` },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return null;
    const info = (await res.json()) as { sub?: string; email?: string; email_verified?: boolean; name?: string };
    if (!info.sub || !info.email || info.email_verified !== true) return null;
    if (tokenInfo.sub && tokenInfo.sub !== info.sub) return null;
    return { sub: info.sub, email: info.email.toLowerCase().trim(), name: info.name };
  }

  return null;
}

export async function getAuthProviders(_req: Request, res: Response) {
  const googleClientId = env.GOOGLE_CLIENT_ID.trim();
  res.json({ googleEnabled: Boolean(googleClientId), googleClientId });
}

export async function googleAuth(req: Request, res: Response, next: NextFunction) {
  try {
    const parsed = googleAuthSchema.parse(req.body);
    const expectedClientId = env.GOOGLE_CLIENT_ID.trim();
    if (!expectedClientId) {
      return res.status(503).json({ message: 'Google sign-in is not configured' });
    }
    const profile = await verifyGooglePayload(parsed, expectedClientId);
    if (!profile) {
      return res.status(401).json({ message: 'Invalid or unverified Google credentials' });
    }

    const existing = await dataStore.findUserByEmail(profile.email);
    if (!existing) {
      let candidate = deriveGoogleUsername(profile.email, profile.name);
      if (await dataStore.findUserByUsername(candidate)) {
        candidate = `${candidate.slice(0, 17)}_${crypto.randomBytes(2).toString('hex')}`;
      }
      const created = await dataStore.createUser({
        username: candidate,
        email: profile.email,
        googleId: profile.sub,
        passwordHash: `google_oauth$${crypto.randomBytes(24).toString('hex')}`,
        avatarIcon: parsed.avatarIcon,
      });
      const token = signToken(created.id, created.username);
      return res.status(201).json({ token, user: created });
    }

    if (existing.googleId && existing.googleId !== profile.sub) {
      return res.status(403).json({ message: 'Google account mismatch for this email' });
    }
    if (!existing.googleId) {
      await dataStore.updateUser(existing.id, { googleId: profile.sub });
    }

    const token = signToken(existing.id, existing.username);
    res.json({ token, user: dataStore.sanitizeUser(existing) });
  } catch (err) {
    next(err);
  }
}

export async function getMe(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    if (!req.userId) return res.status(401).json({ message: 'Unauthorized' });
    const user = await dataStore.findUserById(req.userId);
    if (!user) return res.status(404).json({ message: 'User not found' });
    res.json({ user: dataStore.sanitizeUser(user) });
  } catch (err) {
    next(err);
  }
}

export async function updateProfile(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    if (!req.userId) return res.status(401).json({ message: 'Unauthorized' });
    const parsed = updateProfileSchema.parse(req.body);
    const patch: Record<string, string> = {};
    if (typeof parsed.bio === 'string') patch.bio = parsed.bio;
    if (typeof parsed.avatarColor === 'string') patch.avatarColor = parsed.avatarColor;
    if (typeof parsed.avatarIcon === 'string') patch.avatarIcon = parsed.avatarIcon;
    if (typeof parsed.featuredRobotId === 'string') {
      if (parsed.featuredRobotId.trim() !== '') {
        const featured = await dataStore.findRobotById(parsed.featuredRobotId.trim());
        if (!featured || featured.ownerId !== req.userId) {
          return res.status(403).json({ message: 'Featured robot must belong to you' });
        }
        patch.featuredRobotId = featured.id;
      } else {
        patch.featuredRobotId = '';
      }
    }
    if (typeof parsed.username === 'string') {
      const taken = await dataStore.findUserByUsername(parsed.username);
      if (taken && taken.id !== req.userId) {
        return res.status(409).json({ message: 'Username already taken' });
      }
      patch.username = parsed.username;
    }
    const updated = await dataStore.updateUser(req.userId, patch);
    if (!updated) return res.status(404).json({ message: 'User not found' });
    if (patch.username) {
      await dataStore.updateOwnerUsername(req.userId, patch.username);
    }
    res.json({ user: updated });
  } catch (err) {
    next(err);
  }
}

export async function changePassword(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    if (!req.userId) return res.status(401).json({ message: 'Unauthorized' });
    const parsed = changePasswordSchema.parse(req.body);
    const user = await dataStore.findUserById(req.userId);
    if (!user) return res.status(404).json({ message: 'User not found' });

    const valid = user.passwordHash.startsWith('pbkdf2_sha256$')
      ? await verifyPbkdf2Hash(parsed.currentPassword, user.passwordHash)
      : await bcrypt.compare(parsed.currentPassword, user.passwordHash);
    if (!valid) {
      return res.status(401).json({ message: 'Current password is incorrect' });
    }

    const passwordHash = await hashPbkdf2Password(parsed.newPassword);
    await dataStore.updateUser(req.userId, { passwordHash });
    res.json({ updated: true });
  } catch (err) {
    next(err);
  }
}

export async function getPublicProfile(req: Request, res: Response, next: NextFunction) {
  try {
    const user = await dataStore.findUserByUsername(req.params.username);
    if (!user) return res.status(404).json({ message: 'Engineer not found' });
    const [allPublished, battles] = await Promise.all([
      dataStore.listPublishedRobots(),
      dataStore.listBattlesByUser(user.id),
    ]);
    const robots = allPublished.filter((r) => r.ownerId === user.id);
    const featuredRobot =
      (user.featuredRobotId ? robots.find((r) => r.id === user.featuredRobotId) : null) || robots[0] || null;
    const { email: _email, ...publicUser } = dataStore.sanitizeUser(user);
    res.json({
      profile: publicUser,
      robots,
      featuredRobot,
      recentBattles: battles.slice(0, 6),
    });
  } catch (err) {
    next(err);
  }
}
