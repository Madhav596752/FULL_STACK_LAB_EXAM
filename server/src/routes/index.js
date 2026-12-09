import { Router } from 'express';
import { validate } from '../middlewares/validate.js';
import { trackParamsSchema } from '../validators/ride.validator.js';
import * as rideController from '../controllers/ride.controller.js';
import authRoutes from './auth.routes.js';
import captainRoutes from './captain.routes.js';
import fareRoutes from './fare.routes.js';
import rideRoutes from './ride.routes.js';
import adminRoutes from './admin.routes.js';
import supportRoutes from './support.routes.js';
import walletRoutes from './wallet.routes.js';

const router = Router();

router.get('/health', (req, res) => res.json({ success: true, data: { status: 'ok' } }));
router.get('/track/:token', validate(trackParamsSchema, 'params'), rideController.track);
router.use('/auth', authRoutes);
router.use('/captains', captainRoutes);
router.use('/fares', fareRoutes);
router.use('/rides', rideRoutes);
router.use('/admin', adminRoutes);
router.use('/support', supportRoutes);
router.use(walletRoutes);

export default router;
