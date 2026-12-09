import rateLimit from 'express-rate-limit';
import { httpError } from '../utils/httpError.js';

// Our own handler keeps the error shape the same as every other error.
const handler = (req, res, next) =>
  next(httpError(429, 'TOO_MANY_REQUESTS', 'Too many requests, please slow down'));

// Login/register: stops password guessing.
export const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 30, handler });

// Fare estimates and bookings.
export const bookingLimiter = rateLimit({ windowMs: 60 * 1000, limit: 30, handler });
