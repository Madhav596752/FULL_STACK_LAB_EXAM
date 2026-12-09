import { asyncHandler } from '../utils/asyncHandler.js';
import { sendSuccess } from '../utils/response.js';
import * as adminService from '../services/admin.service.js';

export const listCaptains = asyncHandler(async (req, res) => {
  sendSuccess(res, await adminService.listCaptains(req.query));
});

export const setApproval = asyncHandler(async (req, res) => {
  const captain = await adminService.setApproval(req.params.id, req.body.approved);
  sendSuccess(res, captain, req.body.approved ? 'Captain approved' : 'Captain blocked');
});
