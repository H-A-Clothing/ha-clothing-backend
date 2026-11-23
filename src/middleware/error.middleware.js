import { AppError } from '../utils/errors.js';
import { env } from '../config/env.js';

export function notFoundHandler(req, res) {
  res.status(404).json({
    error: { status: 404, message: `Route not found: ${req.method} ${req.originalUrl}` },
  });
}

// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, next) {
  if (err instanceof AppError) {
    return res.status(err.statusCode).json({
      error: { status: err.statusCode, message: err.message, details: err.details },
    });
  }

  // Invalid JSON body
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: { status: 400, message: 'Invalid JSON body' } });
  }

  // PostgreSQL unique constraint violation (e.g. duplicate email)
  if (err.code === '23505') {
    return res.status(409).json({
      error: { status: 409, message: 'A record with this value already exists' },
    });
  }

  console.error(err);
  res.status(500).json({
    error: {
      status: 500,
      message: env.nodeEnv === 'production' ? 'Internal server error' : err.message,
    },
  });
}