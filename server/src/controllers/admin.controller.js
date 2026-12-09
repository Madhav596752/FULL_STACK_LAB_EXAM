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

export const overview = asyncHandler(async (req, res) => {
  sendSuccess(res, await adminService.getDashboardOverview());
});

export const live = asyncHandler(async (req, res) => {
  sendSuccess(res, await adminService.listLiveOperations());
});

export const listRides = asyncHandler(async (req, res) => {
  sendSuccess(res, await adminService.listRides(req.query));
});

export const listTransactions = asyncHandler(async (req, res) => {
  sendSuccess(res, await adminService.listTransactions(req.query));
});

export const getSettings = asyncHandler(async (req, res) => {
  sendSuccess(res, await adminService.getPricingSettings());
});

export const updateSettings = asyncHandler(async (req, res) => {
  sendSuccess(res, await adminService.updatePricingSettings(req.body), 'Pricing settings saved');
});

export const refundRide = asyncHandler(async (req, res) => {
  sendSuccess(res, await adminService.refundWalletRide(req.params.id), 'Wallet refund completed');
});

export const listSupportTickets = asyncHandler(async (req, res) => {
  sendSuccess(res, await adminService.listTickets(req.query));
});

export const updateSupportTicket = asyncHandler(async (req, res) => {
  sendSuccess(
    res,
    await adminService.updateTicket(req.params.id, req.body),
    'Support ticket updated',
  );
});
