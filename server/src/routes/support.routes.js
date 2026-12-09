import { Router } from 'express';
import { requireAuth, requireRole } from '../middlewares/auth.js';
import { validate } from '../middlewares/validate.js';
import {
  createSupportTicketSchema,
  supportListQuerySchema,
} from '../validators/support.validator.js';
import * as controller from '../controllers/support.controller.js';

const router = Router();

router.use(requireAuth, requireRole('RIDER', 'CAPTAIN'));
router.get('/', validate(supportListQuerySchema, 'query'), controller.mine);
router.post('/', validate(createSupportTicketSchema), controller.create);

export default router;
