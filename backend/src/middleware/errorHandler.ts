import { Request, Response, NextFunction } from 'express';
import { ZodError } from 'zod';

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  const isZod =
    err instanceof ZodError ||
    (typeof err === 'object' &&
      err !== null &&
      (err as { name?: string }).name === 'ZodError' &&
      Array.isArray((err as { errors?: unknown[] }).errors));
  if (isZod) {
    const issues = (err as ZodError).errors;
    return res.status(400).json({
      message: issues[0]?.message || 'Validation failed',
      errors: issues,
    });
  }
  console.error('[API Error]', err);
  const message = err instanceof Error ? err.message : 'Internal server error';
  return res.status(500).json({ message });
}
