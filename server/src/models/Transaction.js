import mongoose from 'mongoose';

// The ledger: every money movement is one row. Amounts are integer paise.
const transactionSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    type: {
      type: String,
      enum: ['TOPUP', 'RIDE_PAYMENT', 'CAPTAIN_EARNING', 'PLATFORM_FEE', 'CANCEL_FEE', 'REFUND'],
      required: true,
    },
    direction: { type: String, enum: ['CREDIT', 'DEBIT'], required: true },
    amount: { type: Number, required: true, min: 0 },
    balanceAfter: { type: Number, required: true },
    rideId: { type: mongoose.Schema.Types.ObjectId, ref: 'Ride' },
  },
  { timestamps: true },
);

transactionSchema.index({ userId: 1, createdAt: -1 });
transactionSchema.index(
  { rideId: 1, userId: 1, type: 1 },
  { unique: true, partialFilterExpression: { type: 'REFUND', rideId: { $exists: true } } },
);

export const Transaction = mongoose.model('Transaction', transactionSchema);
