import { asyncHandler } from '../utils/asyncHandler.js';
import { httpError } from '../utils/httpError.js';
import { authenticateToken } from '../services/auth.service.js';

// Reads "Authorization: Bearer <token>" and sets req.user = { id, role }.
export const requireAuth = asyncHandler(async (req, res, next) => {
  const [scheme, token] = (req.headers.authorization || '').split(' ');
  if (scheme !== 'Bearer' || !token) {
    throw httpError(401, 'UNAUTHENTICATED', 'Please log in first');
  }
  req.user = await authenticateToken(token);
  next();
});

// Role check on the server. Hiding a button in the UI is not security.
export const requireRole =
  (...roles) =>
  (req, res, next) => {
    if (!roles.includes(req.user.role)) {
      return next(httpError(403, 'FORBIDDEN', 'You do not have access to this action'));
    }
    next();
  };
