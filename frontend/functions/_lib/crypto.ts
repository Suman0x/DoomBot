import bcrypt from 'bcryptjs';

const PBKDF2_ITERATIONS = 100_000;
const PBKDF2_PREFIX = 'pbkdf2_sha256';
const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function hexToBytes(hex: string): Uint8Array {
  if (hex.length % 2 !== 0) return new Uint8Array(0);
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i += 1) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

function base64UrlEncodeBytes(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlEncodeJson(obj: unknown): string {
  return base64UrlEncodeBytes(textEncoder.encode(JSON.stringify(obj)));
}

function base64UrlDecodeBytes(input: string): Uint8Array {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((input.length + 3) % 4);
  const binary = atob(padded);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function toBufferSource(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy;
}

async function derivePbkdf2(password: string, salt: Uint8Array, iterations: number): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey('raw', toBufferSource(textEncoder.encode(password)), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: toBufferSource(salt), iterations, hash: 'SHA-256' },
    key,
    256
  );
  return new Uint8Array(bits);
}

/**
 * Hash a password with Web Crypto PBKDF2-SHA256 so it executes natively under Workers CPU limits.
 */
export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const derived = await derivePbkdf2(password, salt, PBKDF2_ITERATIONS);
  return `${PBKDF2_PREFIX}$${PBKDF2_ITERATIONS}$${bytesToHex(salt)}$${bytesToHex(derived)}`;
}

export function isLegacyBcryptHash(storedHash: string): boolean {
  return /^\$2[aby]\$\d{2}\$/.test(storedHash);
}

/**
 * Verify a password against either a PBKDF2-SHA256 hash (constant time) or a legacy bcrypt hash.
 */
export async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  if (isLegacyBcryptHash(storedHash)) {
    return bcrypt.compare(password, storedHash);
  }
  const parts = storedHash.split('$');
  if (parts.length !== 4 || parts[0] !== PBKDF2_PREFIX) {
    return false;
  }
  const iterations = Number(parts[1]);
  if (!Number.isFinite(iterations) || iterations < 1) return false;
  const salt = hexToBytes(parts[2]);
  const expected = hexToBytes(parts[3]);
  if (!salt.length || !expected.length) return false;
  const actual = await derivePbkdf2(password, salt, iterations);
  return constantTimeEqual(actual, expected);
}

function parseExpiresInSec(raw?: string): number {
  const value = (raw || '7d').trim();
  const match = value.match(/^(\d+)([smhd]?)$/i);
  if (!match) return 7 * 24 * 60 * 60;
  const n = Number(match[1]);
  const unit = (match[2] || 's').toLowerCase();
  const mult = unit === 'd' ? 86400 : unit === 'h' ? 3600 : unit === 'm' ? 60 : 1;
  return n * mult;
}

async function importHmacKey(secret: string, usages: KeyUsage[]): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    'raw',
    toBufferSource(textEncoder.encode(secret)),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    usages
  );
}

/**
 * Sign an HS256 JWT compatible with jsonwebtoken.
 */
export async function signJwt(
  payload: { userId: string; username: string },
  secret: string,
  expiresIn?: string
): Promise<string> {
  const nowSec = Math.floor(Date.now() / 1000);
  const exp = nowSec + parseExpiresInSec(expiresIn);
  const headerPart = base64UrlEncodeJson({ alg: 'HS256', typ: 'JWT' });
  const payloadPart = base64UrlEncodeJson({ ...payload, iat: nowSec, exp });
  const signingInput = `${headerPart}.${payloadPart}`;
  const key = await importHmacKey(secret, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, toBufferSource(textEncoder.encode(signingInput))));
  return `${signingInput}.${base64UrlEncodeBytes(sig)}`;
}

const DEV_JWT_SECRET = 'doombot-dev-secret-change-in-production';
const MIN_JWT_SECRET_LENGTH = 32;

export function isLocalRequestUrl(requestUrl: string): boolean {
  try {
    const hostname = new URL(requestUrl).hostname.toLowerCase();
    return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1' || hostname === '[::1]';
  } catch {
    return false;
  }
}

/**
 * Resolve the JWT signing/verification secret, failing closed in non-local environments
 * when JWT_SECRET is missing or shorter than 32 characters.
 */
export function resolveJwtSecret(secret: string | undefined, requestUrl: string): string {
  const trimmed = secret?.trim() || '';
  if (isLocalRequestUrl(requestUrl)) {
    return trimmed || DEV_JWT_SECRET;
  }
  if (trimmed.length < MIN_JWT_SECRET_LENGTH) {
    throw new Error('JWT_SECRET must be configured with at least 32 characters in non-local environments.');
  }
  return trimmed;
}

/**
 * Verify an HS256 JWT and return its decoded claims or null if invalid/expired.
 */
export async function verifyJwt(
  token: string,
  secret: string
): Promise<{ userId: string; username: string } | null> {
  try {
    if (!secret) return null;
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const [headerPart, payloadPart, sigPart] = parts;

    const header = JSON.parse(textDecoder.decode(base64UrlDecodeBytes(headerPart))) as {
      alg?: unknown;
      typ?: unknown;
    };
    if (!header || header.alg !== 'HS256') {
      return null;
    }

    const signingInput = `${headerPart}.${payloadPart}`;
    const key = await importHmacKey(secret, ['verify']);
    const sigBytes = base64UrlDecodeBytes(sigPart);
    const valid = await crypto.subtle.verify('HMAC', key, toBufferSource(sigBytes), toBufferSource(textEncoder.encode(signingInput)));
    if (!valid) return null;

    const decoded = JSON.parse(textDecoder.decode(base64UrlDecodeBytes(payloadPart))) as {
      userId?: unknown;
      username?: unknown;
      exp?: unknown;
    };
    const nowSec = Math.floor(Date.now() / 1000);
    if (typeof decoded.exp !== 'number' || !Number.isFinite(decoded.exp) || decoded.exp <= nowSec) {
      return null;
    }
    if (typeof decoded.userId !== 'string' || !decoded.userId || typeof decoded.username !== 'string' || !decoded.username) {
      return null;
    }
    return { userId: decoded.userId, username: decoded.username };
  } catch {
    return null;
  }
}
