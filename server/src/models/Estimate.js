import mongoose from 'mongoose';

const place = {
  address: String,
  point: {
    type: { type: String, enum: ['Point'], default: 'Point' },
    coordinates: { type: [Number], required: true },
  },
};

const estimateSchema = new mongoose.Schema({
  riderId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  pickup: place,
  drop: place,
  route: {
    polyline: String,
    distanceM: Number,
    durationS: Number,
    approximate: { type: Boolean, default: false },
  },
  // Fare breakdown in paise, computed by the server at estimate time (SPEC section 4.1).
  fare: {
    base: Number,
    distance: Number,
    time: Number,
    surge: Number,
    total: Number,
  },
  rideId: { type: mongoose.Schema.Types.ObjectId, ref: 'Ride', default: null },
  // TTL index: MongoDB deletes the document at expiresAt (checked about once a minute,
  // so always compare expiresAt with the current time when reading too).
  expiresAt: { type: Date, required: true, index: { expires: 0 } },
});

export const Estimate = mongoose.model('Estimate', estimateSchema);
