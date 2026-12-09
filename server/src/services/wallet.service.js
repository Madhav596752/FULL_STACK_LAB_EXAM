import mongoose from 'mongoose';
import { Transaction } from '../models/Transaction.js';
import { User } from '../models/User.js';
import { httpError } from '../utils/httpError.js';

export async function getWallet(userId) {
  const user = await User.findById(userId).select('walletPaise cashDueFlag');
  if (!user) throw httpError(404, 'USER_NOT_FOUND', 'Account not found');
  return { walletPaise: user.walletPaise, cashDueFlag: user.cashDueFlag };
}

// Mock payment gateway: always approves. Kept as its own function so a real
// gateway call could replace it without touching the ledger code below.
function mockGatewayCharge(amountPaise) {
  return { approved: true, reference: `MOCK-${Date.now()}`, amountPaise };
}

export async function topUpWallet(userId, amountPaise) {
  const charge = mockGatewayCharge(amountPaise);
  if (!charge.approved) throw httpError(402, 'PAYMENT_FAILED', 'Payment was not approved');

  const session = await mongoose.startSession();
  let result;
  try {
    // Balance change and ledger row are one transaction: both happen or neither does,
    // so walletPaise can never drift away from the sum of the ledger.
    await session.withTransaction(async () => {
      const user = await User.findByIdAndUpdate(
        userId,
        { $inc: { walletPaise: amountPaise } },
        { new: true, session },
      );
      if (!user) throw httpError(404, 'USER_NOT_FOUND', 'Account not found');
      const [row] = await Transaction.create(
        [
          {
            userId,
            type: 'TOPUP',
            direction: 'CREDIT',
            amount: amountPaise,
            balanceAfter: user.walletPaise,
          },
        ],
        { session },
      );
      result = { walletPaise: user.walletPaise, transaction: row };
    });
  } finally {
    await session.endSession();
  }
  return result;
}

export async function listMyTransactions(userId, { page, limit, sort }) {
  const filter = { userId };
  // _id as a tie-breaker keeps page boundaries stable when rows share a sort value.
  const sortBy = { [sort.replace('-', '')]: sort.startsWith('-') ? -1 : 1, _id: -1 };
  const [items, total] = await Promise.all([
    Transaction.find(filter)
      .sort(sortBy)
      .skip((page - 1) * limit)
      .limit(limit),
    Transaction.countDocuments(filter),
  ]);
  return { items, page, limit, total, totalPages: Math.ceil(total / limit) };
}
