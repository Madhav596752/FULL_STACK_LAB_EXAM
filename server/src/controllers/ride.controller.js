import { asyncHandler } from '../utils/asyncHandler.js';
import { sendSuccess } from '../utils/response.js';
import * as rideService from '../services/ride.service.js';
import * as dispatchService from '../services/dispatch.service.js';

export const request = asyncHandler(async (req, res) => {
  sendSuccess(res, await rideService.requestRide(req.user.id, req.body), 'Ride request sent', 201);
});

export const accept = asyncHandler(async (req, res) => {
  sendSuccess(res, await dispatchService.acceptOffer(req.user.id, req.params.id), 'Ride accepted');
});

export const cancel = asyncHandler(async (req, res) => {
  sendSuccess(res, await rideService.cancelRide(req.user.id, req.params.id), 'Ride cancelled');
});

export const arrived = asyncHandler(async (req, res) => {
  sendSuccess(res, await rideService.markArrived(req.user.id, req.params.id), 'Marked as arrived');
});

export const start = asyncHandler(async (req, res) => {
  const ride = await rideService.startRide(req.user.id, req.params.id, req.body.otp);
  sendSuccess(res, ride, 'Ride started');
});

export const complete = asyncHandler(async (req, res) => {
  sendSuccess(res, await rideService.completeRide(req.user.id, req.params.id), 'Ride completed');
});

export const list = asyncHandler(async (req, res) => {
  sendSuccess(res, await rideService.listMyRides(req.user.id, req.user.role, req.query));
});

export const get = asyncHandler(async (req, res) => {
  sendSuccess(res, await rideService.getRideForUser(req.user.id, req.user.role, req.params.id));
});

export const current = asyncHandler(async (req, res) => {
  sendSuccess(res, await rideService.getCurrentRide(req.user.id, req.user.role));
});

export const simOtp = asyncHandler(async (req, res) => {
  sendSuccess(res, await rideService.getSimOtp(req.user.id, req.params.id));
});

export const rate = asyncHandler(async (req, res) => {
  const result = await rideService.rateRide(req.user.id, req.user.role, req.params.id, req.body);
  sendSuccess(res, result, 'Rating submitted', 201);
});

export const share = asyncHandler(async (req, res) => {
  sendSuccess(res, await rideService.createShareToken(req.user.id, req.params.id), 'Share link ready');
});

export const track = asyncHandler(async (req, res) => {
  sendSuccess(res, await rideService.getTrackedRide(req.params.token));
});
