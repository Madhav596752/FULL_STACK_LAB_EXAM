import { asyncHandler } from '../utils/asyncHandler.js';
import { sendSuccess } from '../utils/response.js';
import * as supportService from '../services/support.service.js';

export const create = asyncHandler(async (req, res) => {
  sendSuccess(
    res,
    await supportService.createTicket(req.user.id, req.user.role, req.body),
    'Support request submitted',
    201,
  );
});

export const mine = asyncHandler(async (req, res) => {
  sendSuccess(res, await supportService.listMyTickets(req.user.id, req.query));
});
