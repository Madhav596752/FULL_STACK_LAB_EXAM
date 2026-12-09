import { asyncHandler } from '../utils/asyncHandler.js';
import { sendSuccess } from '../utils/response.js';
import * as captainService from '../services/captain.service.js';

export const getMe = asyncHandler(async (req, res) => {
  sendSuccess(res, await captainService.getMyCaptain(req.user.id));
});

export const getEarnings = asyncHandler(async (req, res) => {
  sendSuccess(res, await captainService.getMyEarnings(req.user.id));
});

export const getHubs = asyncHandler(async (req, res) => {
  sendSuccess(res, captainService.listHubs());
});

export const onboard = asyncHandler(async (req, res) => {
  const captain = await captainService.onboard(req.user.id, req.body, req.file);
  sendSuccess(res, captain, 'Details submitted, waiting for admin approval', 201);
});

export const setStatus = asyncHandler(async (req, res) => {
  sendSuccess(res, await captainService.setStatus(req.user.id, req.body));
});
