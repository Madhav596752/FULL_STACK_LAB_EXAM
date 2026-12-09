import { Router } from 'express';
import { requireAuth, requireRole } from '../middlewares/auth.js';
import { bookingLimiter } from '../middlewares/rateLimiters.js';
import { validate } from '../middlewares/validate.js';
import { requestRideSchema, rideParamsSchema } from '../validators/ride.validator.js';
import * as controller from '../controllers/ride.controller.js';

const router = Router();

router.get('/current', requireAuth, requireRole('RIDER', 'CAPTAIN'), controller.current);
router.post(
  '/',
  requireAuth,
  requireRole('RIDER'),
  bookingLimiter,
  validate(requestRideSchema),
  controller.request,
);
router.get('/:id', requireAuth, validate(rideParamsSchema, 'params'), controller.get);
router.post(
  '/:id/accept',
  requireAuth,
  requireRole('CAPTAIN'),
  validate(rideParamsSchema, 'params'),
  controller.accept,
);
router.post(
  '/:id/cancel',
  requireAuth,
  requireRole('RIDER'),
  validate(rideParamsSchema, 'params'),
  controller.cancel,
);

export default router;
