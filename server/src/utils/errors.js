import { logger } from './logger.js';

export class AppError extends Error {
  constructor(statusCode, code, message, details = undefined) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export class ValidationError extends AppError {
  constructor(message, details) {
    super(400, 'VALIDATION_ERROR', message, details);
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = 'Authentication required.') {
    super(401, 'UNAUTHORIZED', message);
  }
}

export class ForbiddenError extends AppError {
  constructor(message = 'Access denied.') {
    super(403, 'FORBIDDEN', message);
  }
}

export class NotFoundError extends AppError {
  constructor(message = 'Resource not found.') {
    super(404, 'NOT_FOUND', message);
  }
}

export class ConflictError extends AppError {
  constructor(message = 'Resource conflict.', details = undefined) {
    super(409, 'CONFLICT', message, details);
  }
}

export function formatErrorMessage(err) {
  if (!err) return 'Unknown error';
  if (err.message) return err.message;
  if (Array.isArray(err.errors) && err.errors.length > 0) {
    const inner = err.errors.map((item) => item?.message || item?.code).filter(Boolean).join('; ');
    if (inner) return `${err.code ? `${err.code}: ` : ''}${inner}`;
  }
  return err.code || err.name || String(err);
}

export function errorMiddleware(err, req, res, _next) {
  if (err instanceof AppError) {
    return res.status(err.statusCode).json({
      error: {
        code: err.code,
        message: err.message,
        ...(err.details ? { details: err.details } : {}),
      },
    });
  }

  if (err?.type === 'entity.too.large') {
    return res.status(413).json({
      error: { code: 'PAYLOAD_TOO_LARGE', message: 'Request payload exceeds maximum allowed size.' },
    });
  }

  if (err?.code === '23505') {
    return res.status(409).json({
      error: { code: 'UNIQUE_CONSTRAINT', message: 'A conflicting record already exists.' },
    });
  }

  logger.error('Unhandled server error', {
    path: req.path,
    method: req.method,
    errorMessage: formatErrorMessage(err),
  });

  return res.status(500).json({
    error: {
      code: 'INTERNAL_ERROR',
      message: 'An unexpected error occurred. Please try again.',
    },
  });
}
