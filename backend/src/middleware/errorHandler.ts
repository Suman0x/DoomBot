import { Request, Response, NextFunction } from 'express';
import { ZodError } from 'zod';

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  if (err instanceof ZodError) {
    return res.status(400).json({
      message: err.errors[0]?.message || 'Validation failed',
      errors: err.errors,
    });
  }
  console.error('[API Error]', err);
  const message = err instanceof Error ? err.message : 'Internal server error';
  return res.status(500).json({ message });
}
