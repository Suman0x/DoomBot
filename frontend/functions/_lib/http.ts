import { ZodError } from 'zod';

export const MAX_BODY_BYTES = 2 * 1024 * 1024; // 2 MB

const textDecoder = new TextDecoder();
const textEncoder = new TextEncoder();

export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export function jsonResponse(data: unknown, status = 200, extraHeaders?: Record<string, string>): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...extraHeaders,
    },
  });
}

async function readBodyTextWithLimit(request: Request, maxBytes: number): Promise<string> {
  const contentLengthHeader = request.headers.get('Content-Length');
  if (contentLengthHeader) {
    const declaredLength = Number(contentLengthHeader);
    if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
      throw new HttpError(413, 'Payload too large (max 2MB)');
    }
  }

  if (!request.body) {
    const text = await request.text();
    if (textEncoder.encode(text).byteLength > maxBytes) {
      throw new HttpError(413, 'Payload too large (max 2MB)');
    }
    return text;
  }

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel().catch(() => undefined);
        throw new HttpError(413, 'Payload too large (max 2MB)');
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const combined = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return textDecoder.decode(combined);
}

export async function readJsonBody(request: Request): Promise<Record<string, unknown>> {
  const text = await readBodyTextWithLimit(request, MAX_BODY_BYTES);
  if (!text.trim()) return {};
  try {
    const parsed = JSON.parse(text);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    throw new HttpError(400, 'Invalid JSON request body');
  }
}

export function logErrorJson(scope: string, err: unknown, extra?: Record<string, unknown>): void {
  const payload = {
    level: 'error',
    scope,
    timestamp: new Date().toISOString(),
    name: err instanceof Error ? err.name : undefined,
    message: err instanceof Error ? err.message : String(err),
    stack: err instanceof Error ? err.stack : undefined,
    ...extra,
  };
  console.error(JSON.stringify(payload));
}

function mapDuplicateKeyMessage(err: {
  keyPattern?: Record<string, unknown>;
  keyValue?: Record<string, unknown>;
}): string {
  const keys = new Set<string>([
    ...Object.keys(err.keyPattern || {}),
    ...Object.keys(err.keyValue || {}),
  ]);
  if (keys.has('email')) return 'An account with this email already exists';
  if (keys.has('username')) return 'This username is already taken';
  return 'A record with this value already exists';
}

export function handleApiError(err: unknown): Response {
  if (err instanceof HttpError) {
    return jsonResponse({ message: err.message }, err.status);
  }
  const isZod =
    err instanceof ZodError ||
    (typeof err === 'object' &&
      err !== null &&
      (err as { name?: string }).name === 'ZodError' &&
      Array.isArray((err as { errors?: unknown[] }).errors));
  if (isZod) {
    const issues = (err as ZodError).errors;
    return jsonResponse(
      {
        message: issues[0]?.message || 'Validation failed',
        errors: issues,
      },
      400
    );
  }
  const mongoErr = err as {
    code?: number;
    keyPattern?: Record<string, unknown>;
    keyValue?: Record<string, unknown>;
  };
  if (mongoErr?.code === 11000) {
    return jsonResponse({ message: mapDuplicateKeyMessage(mongoErr) }, 409);
  }
  logErrorJson('pages-api', err);
  return jsonResponse({ message: 'Internal server error' }, 500);
}
