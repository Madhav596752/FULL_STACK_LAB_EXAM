import { Router } from 'express';
import { requireAuth, requireRole } from '../middlewares/auth.js';
import { bookingLimiter } from '../middlewares/rateLimiters.js';
import { validate } from '../middlewares/validate.js';
import {
  listRidesQuerySchema,
  rateRideSchema,
  requestRideSchema,
  rideParamsSchema,
  startRideSchema,
} from '../validators/ride.validator.js';
import * as controller from '../controllers/ride.controller.js';

const router = Router();

router.get(
  '/',
  requireAuth,
  requireRole('RIDER', 'CAPTAIN'),
  validate(listRidesQuerySchema, 'query'),
  controller.list,
);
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
router.get(
  '/:id/sim-otp',
  requireAuth,
  requireRole('CAPTAIN'),
  validate(rideParamsSchema, 'params'),
  controller.simOtp,
);
router.post(
  '/:id/accept',
  requireAuth,
  requireRole('CAPTAIN'),
  validate(rideParamsSchema, 'params'),
  controller.accept,
);
router.post(
  '/:id/arrived',
  requireAuth,
  requireRole('CAPTAIN'),
  validate(rideParamsSchema, 'params'),
  controller.arrived,
);
router.post(
  '/:id/start',
  requireAuth,
  requireRole('CAPTAIN'),
  validate(rideParamsSchema, 'params'),
  validate(startRideSchema),
  controller.start,
);
router.post(
  '/:id/complete',
  requireAuth,
  requireRole('CAPTAIN'),
  validate(rideParamsSchema, 'params'),
  controller.complete,
);
router.post(
  '/:id/cancel',
  requireAuth,
  requireRole('RIDER'),
  validate(rideParamsSchema, 'params'),
  controller.cancel,
);
router.post(
  '/:id/rating',
  requireAuth,
  requireRole('RIDER', 'CAPTAIN'),
  validate(rideParamsSchema, 'params'),
  validate(rateRideSchema),
  controller.rate,
);
router.post(
  '/:id/share',
  requireAuth,
  requireRole('RIDER'),
  validate(rideParamsSchema, 'params'),
  controller.share,
);

export default router;
