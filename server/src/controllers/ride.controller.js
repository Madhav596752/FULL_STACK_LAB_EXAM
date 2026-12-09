import { asyncHandler } from '../utils/asyncHandler.js';
import { sendSuccess } from '../utils/response.js';
import * as rideService from '../services/ride.service.js';

export const request = asyncHandler(async (req, res) => {
  sendSuccess(res, await rideService.requestRide(req.user.id, req.body), 'Ride request sent', 201);
});

export const accept = asyncHandler(async (req, res) => {
  sendSuccess(res, await rideService.acceptRide(req.user.id, req.params.id), 'Ride accepted');
});

export const cancel = asyncHandler(async (req, res) => {
  sendSuccess(res, await rideService.cancelRide(req.user.id, req.params.id), 'Ride cancelled');
});

export const get = asyncHandler(async (req, res) => {
  sendSuccess(res, await rideService.getRideForUser(req.user.id, req.user.role, req.params.id));
});

export const current = asyncHandler(async (req, res) => {
  sendSuccess(res, await rideService.getCurrentRide(req.user.id, req.user.role));
});
