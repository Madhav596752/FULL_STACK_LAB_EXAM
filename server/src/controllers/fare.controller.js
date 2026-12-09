import { asyncHandler } from '../utils/asyncHandler.js';
import { sendSuccess } from '../utils/response.js';
import * as fareService from '../services/fare.service.js';

export const estimate = asyncHandler(async (req, res) => {
  const { pickup, drop } = req.body;
  sendSuccess(res, await fareService.createEstimate(req.user.id, pickup, drop), undefined, 201);
});
