import { Router } from 'express';
import { validate } from '../middlewares/validate.js';
import { requireAuth, requireRole } from '../middlewares/auth.js';
import { bookingLimiter } from '../middlewares/rateLimiters.js';
import { estimateSchema } from '../validators/fare.validator.js';
import * as controller from '../controllers/fare.controller.js';

const router = Router();

router.post(
  '/estimate',
  requireAuth,
  requireRole('RIDER'),
  bookingLimiter,
  validate(estimateSchema),
  controller.estimate,
);

export default router;
