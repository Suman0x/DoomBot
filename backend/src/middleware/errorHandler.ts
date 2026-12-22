import { Request, Response, NextFunction } from 'express';
import { ZodError } from 'zod';

export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction) {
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

  console.error(
    JSON.stringify({
      level: 'error',
      msg: 'Unhandled API error',
      path: req.path,
      method: req.method,
      err:
        err instanceof Error
          ? { name: err.name, message: err.message, stack: err.stack }
          : String(err),
    })
  );
  return res.status(500).json({ message: 'Internal server error' });
}
