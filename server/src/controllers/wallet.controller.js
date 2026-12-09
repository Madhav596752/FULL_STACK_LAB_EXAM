import { asyncHandler } from '../utils/asyncHandler.js';
import { sendSuccess } from '../utils/response.js';
import * as walletService from '../services/wallet.service.js';

export const getWallet = asyncHandler(async (req, res) => {
  sendSuccess(res, await walletService.getWallet(req.user.id));
});

export const topUp = asyncHandler(async (req, res) => {
  sendSuccess(
    res,
    await walletService.topUpWallet(req.user.id, req.body.amountPaise),
    'Wallet topped up',
    201,
  );
});

export const listTransactions = asyncHandler(async (req, res) => {
  sendSuccess(res, await walletService.listMyTransactions(req.user.id, req.query));
});
