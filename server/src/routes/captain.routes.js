import { Router } from 'express';
import { validate } from '../middlewares/validate.js';
import { requireAuth, requireRole } from '../middlewares/auth.js';
import { uploadLicence } from '../middlewares/upload.js';
import { onboardSchema, statusSchema } from '../validators/captain.validator.js';
import * as controller from '../controllers/captain.controller.js';

const router = Router();

router.use(requireAuth, requireRole('CAPTAIN'));

router.get('/hubs', controller.getHubs);
router.get('/me', controller.getMe);
router.get('/me/earnings', controller.getEarnings);
// multer must run before validate, because it is what fills req.body for multipart forms.
router.post('/onboard', uploadLicence, validate(onboardSchema), controller.onboard);
router.patch('/me/status', validate(statusSchema), controller.setStatus);

export default router;
