import { ForbiddenError, UnauthorizedError } from '../utils/errors.js';

// Use after authenticate. Example: router.get('/x', authenticate, requireRole('admin'), handler)
export function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return next(new UnauthorizedError());
    }
    if (!allowedRoles.includes(req.user.role)) {
      return next(new ForbiddenError());
    }
    next();
  };
}