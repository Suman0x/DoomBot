import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env';

export interface AuthRequest extends Request {
  userId?: string;
  username?: string;
}

export interface VerifiedJwtPayload {
  userId: string;
  username: string;
  exp: number;
}

export function verifyJwtToken(token: string): VerifiedJwtPayload | null {
  try {
    const decoded = jwt.verify(token, env.JWT_SECRET, { algorithms: ['HS256'] });
    if (!decoded || typeof decoded !== 'object') return null;
    const payload = decoded as { userId?: unknown; username?: unknown; exp?: unknown };
    if (
      typeof payload.userId !== 'string' ||
      !payload.userId ||
      typeof payload.username !== 'string' ||
      !payload.username ||
      typeof payload.exp !== 'number' ||
      !Number.isFinite(payload.exp)
    ) {
      return null;
    }
    return {
      userId: payload.userId,
      username: payload.username,
      exp: payload.exp,
    };
  } catch {
    return null;
  }
}

export function requireAuth(req: AuthRequest, res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    return res.status(401).json({ message: 'Authentication required' });
  }
  const token = header.slice(7);
  const payload = verifyJwtToken(token);
  if (!payload) {
    return res.status(401).json({ message: 'Invalid or expired session token' });
  }
  req.userId = payload.userId;
  req.username = payload.username;
  next();
}

export function optionalAuth(req: AuthRequest, _res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (header && header.startsWith('Bearer ')) {
    const payload = verifyJwtToken(header.slice(7));
    if (payload) {
      req.userId = payload.userId;
      req.username = payload.username;
    }
  }
  next();
}
