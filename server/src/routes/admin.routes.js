import { Router } from 'express';
import { validate } from '../middlewares/validate.js';
import { requireAuth, requireRole } from '../middlewares/auth.js';
import {
  adminRideQuery,
  approvalSchema,
  captainListQuery,
  adminIdParams,
  settingsUpdateSchema,
  supportAdminQuery,
  transactionQuery,
} from '../validators/admin.validator.js';
import { updateSupportTicketSchema } from '../validators/support.validator.js';
import * as controller from '../controllers/admin.controller.js';

const router = Router();

router.use(requireAuth, requireRole('ADMIN'));

router.get('/captains', validate(captainListQuery, 'query'), controller.listCaptains);
router.patch('/captains/:id', validate(approvalSchema), controller.setApproval);
router.get('/overview', controller.overview);
router.get('/live', controller.live);
router.get('/rides', validate(adminRideQuery, 'query'), controller.listRides);
router.get('/transactions', validate(transactionQuery, 'query'), controller.listTransactions);
router.get('/settings', controller.getSettings);
router.patch('/settings', validate(settingsUpdateSchema), controller.updateSettings);
router.post('/rides/:id/refund', validate(adminIdParams, 'params'), controller.refundRide);
router.get('/support', validate(supportAdminQuery, 'query'), controller.listSupportTickets);
router.patch(
  '/support/:id',
  validate(adminIdParams, 'params'),
  validate(updateSupportTicketSchema),
  controller.updateSupportTicket,
);

export default router;
