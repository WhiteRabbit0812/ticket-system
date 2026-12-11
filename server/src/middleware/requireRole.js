import { forbidden, unauthorized } from '../errors.js';

/**
 * Allow only the given roles (T1.3). Must run after authenticate.
 * Denies by default: a missing user is 401, any other role is 403 (logged by errorHandler).
 */
export function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) throw unauthorized();
    if (!roles.includes(req.user.role)) throw forbidden();
    next();
  };
}
