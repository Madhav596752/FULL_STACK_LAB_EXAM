import mongoose from 'mongoose';

// pickup and drop share the same shape.
const place = {
  address: String,
  point: {
    type: { type: String, enum: ['Point'], default: 'Point' },
    coordinates: { type: [Number], required: true }, // [lng, lat]
  },
};

const rideSchema = new mongoose.Schema(
  {
    riderId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    captainId: { type: mongoose.Schema.Types.ObjectId, ref: 'Captain', default: null },
    captainRoute: {
      polyline: String,
      distanceM: Number,
      durationS: Number,
      approximate: Boolean,
    },
    captainDistanceM: Number,
    captainEtaS: Number,
    captainLocation: {
      type: { type: String, enum: ['Point'], default: 'Point' },
      coordinates: { type: [Number], default: undefined },
      approximate: Boolean,
    },
    pickup: place,
    drop: place,
    route: {
      polyline: String,
      distanceM: Number,
      durationS: Number,
      approximate: { type: Boolean, default: false },
    },
    status: {
      type: String,
      enum: ['REQUESTED', 'ACCEPTED', 'ARRIVED', 'STARTED', 'COMPLETED', 'CANCELLED', 'NO_CAPTAIN'],
      default: 'REQUESTED',
    },
    otpHash: { type: String, select: false },
    otpAttempts: { type: Number, default: 0 },
    // All money in paise (integers)
    fare: {
      base: Number,
      distance: Number,
      time: Number,
      surge: Number,
      total: Number,
    },
    actualDistanceM: Number,
    paymentMethod: { type: String, enum: ['WALLET', 'CASH'], default: 'WALLET' },
    cancelledBy: { type: String, enum: ['RIDER', 'CAPTAIN', 'SYSTEM'] },
    cancelReason: String,
    times: {
      requestedAt: Date,
      acceptedAt: Date,
      arrivedAt: Date,
      startedAt: Date,
      completedAt: Date,
      cancelledAt: Date,
    },
    shareToken: String,
  },
  { timestamps: true },
);

rideSchema.index({ riderId: 1, createdAt: -1 });
rideSchema.index({ captainId: 1, createdAt: -1 });
rideSchema.index({ status: 1 });
rideSchema.index({ shareToken: 1 }, { sparse: true });

export const Ride = mongoose.model('Ride', rideSchema);
