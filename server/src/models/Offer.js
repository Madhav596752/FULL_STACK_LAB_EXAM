import mongoose from 'mongoose';

const offerSchema = new mongoose.Schema(
  {
    rideId: { type: mongoose.Schema.Types.ObjectId, ref: 'Ride', required: true },
    captainId: { type: mongoose.Schema.Types.ObjectId, ref: 'Captain', required: true },
    status: {
      type: String,
      enum: ['PENDING', 'ACCEPTED', 'DECLINED', 'EXPIRED'],
      default: 'PENDING',
    },
    sentAt: { type: Date, default: Date.now },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true },
);

// A captain can be offered the same ride only once.
offerSchema.index({ rideId: 1, captainId: 1 }, { unique: true });

// At most one PENDING offer per ride and per captain. Partial unique indexes make the
// database enforce it, so two rides racing for the same captain cannot both succeed.
offerSchema.index({ rideId: 1 }, { unique: true, partialFilterExpression: { status: 'PENDING' } });
offerSchema.index(
  { captainId: 1 },
  { unique: true, partialFilterExpression: { status: 'PENDING' } },
);

export const Offer = mongoose.model('Offer', offerSchema);
