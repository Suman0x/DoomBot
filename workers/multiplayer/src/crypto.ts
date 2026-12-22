const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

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

    const key = await crypto.subtle.importKey(
      'raw',
      toBufferSource(textEncoder.encode(secret)),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['verify']
    );
    const valid = await crypto.subtle.verify(
      'HMAC',
      key,
      toBufferSource(base64UrlDecodeBytes(sigPart)),
      toBufferSource(textEncoder.encode(`${headerPart}.${payloadPart}`))
    );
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
