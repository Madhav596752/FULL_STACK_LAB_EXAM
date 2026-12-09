import { Router } from 'express';
import { validate } from '../middlewares/validate.js';
import { requireAuth, requireRole } from '../middlewares/auth.js';
import { approvalSchema, captainListQuery } from '../validators/admin.validator.js';
import * as controller from '../controllers/admin.controller.js';

const router = Router();

router.use(requireAuth, requireRole('ADMIN'));

router.get('/captains', validate(captainListQuery, 'query'), controller.listCaptains);
router.patch('/captains/:id', validate(approvalSchema), controller.setApproval);

export default router;
