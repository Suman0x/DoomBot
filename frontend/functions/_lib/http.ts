import { ZodError } from 'zod';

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

export async function readJsonBody(request: Request): Promise<Record<string, unknown>> {
  const text = await request.text();
  if (!text.trim()) return {};
  try {
    const parsed = JSON.parse(text);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
  } catch {
    throw new HttpError(400, 'Invalid JSON request body');
  }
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
  const mongoErr = err as { code?: number; message?: string };
  if (mongoErr?.code === 11000) {
    return jsonResponse({ message: 'An account with this email or username already exists' }, 409);
  }
  console.error('[Pages API Error]', err);
  const message = err instanceof Error ? err.message : 'Internal server error';
  return jsonResponse({ message }, 500);
}
