import { Router } from 'express';
import { requireAuth, requireRole } from '../middlewares/auth.js';
import { validate } from '../middlewares/validate.js';
import { ledgerQuerySchema, topupSchema } from '../validators/wallet.validator.js';
import * as controller from '../controllers/wallet.controller.js';

// Mounted at the API root because the SPEC paths are /wallet and /transactions.
const router = Router();

router.get('/wallet', requireAuth, controller.getWallet);
router.post(
  '/wallet/topup',
  requireAuth,
  requireRole('RIDER'),
  validate(topupSchema),
  controller.topUp,
);
router.get(
  '/transactions',
  requireAuth,
  validate(ledgerQuerySchema, 'query'),
  controller.listTransactions,
);

export default router;
