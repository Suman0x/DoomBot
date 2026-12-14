import { Request, Response, NextFunction } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { loginSchema, registerSchema } from '@doombot/shared';
import { env } from '../config/env';
import { dataStore } from '../services/dataStore';
import { AuthRequest } from '../middleware/authMiddleware';

function signToken(userId: string, username: string): string {
  return jwt.sign({ userId, username }, env.JWT_SECRET, {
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

    const passwordHash = await bcrypt.hash(parsed.password, 10);
    const user = await dataStore.createUser({
      username: parsed.username,
      email: parsed.email,
      passwordHash,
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

    const valid = await bcrypt.compare(parsed.password, user.passwordHash);
    if (!valid) {
      return res.status(401).json({ message: 'Invalid email or password' });
    }

    const token = signToken(user.id, user.username);
    res.json({ token, user: dataStore.sanitizeUser(user) });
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
    const { bio, avatarColor, username } = req.body as {
      bio?: string;
      avatarColor?: string;
      username?: string;
    };
    const patch: Record<string, string> = {};
    if (typeof bio === 'string') patch.bio = bio.slice(0, 240);
    if (typeof avatarColor === 'string') patch.avatarColor = avatarColor;
    if (typeof username === 'string' && username.trim().length >= 3) {
      const taken = await dataStore.findUserByUsername(username.trim());
      if (taken && taken.id !== req.userId) {
        return res.status(409).json({ message: 'Username already taken' });
      }
      patch.username = username.trim();
    }
    const updated = await dataStore.updateUser(req.userId, patch);
    if (!updated) return res.status(404).json({ message: 'User not found' });
    res.json({ user: updated });
  } catch (err) {
    next(err);
  }
}

export async function getPublicProfile(req: Request, res: Response, next: NextFunction) {
  try {
    const user = await dataStore.findUserByUsername(req.params.username);
    if (!user) return res.status(404).json({ message: 'Engineer not found' });
    const allPublished = await dataStore.listPublishedRobots();
    const robots = allPublished.filter((r) => r.ownerId === user.id);
    const { email: _email, ...publicUser } = dataStore.sanitizeUser(user);
    res.json({ profile: publicUser, robots });
  } catch (err) {
    next(err);
  }
}
