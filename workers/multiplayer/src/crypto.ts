const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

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
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const [headerPart, payloadPart, sigPart] = parts;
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
      userId?: string;
      username?: string;
      exp?: number;
    };
    if (typeof decoded.exp === 'number' && decoded.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    if (!decoded.userId || !decoded.username) return null;
    return { userId: decoded.userId, username: decoded.username };
  } catch {
    return null;
  }
}
