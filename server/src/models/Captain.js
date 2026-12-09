import mongoose from 'mongoose';

const captainSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    vehicle: {
      number: { type: String, required: true, uppercase: true, trim: true },
      model: { type: String, required: true, trim: true },
      colour: { type: String, required: true, trim: true },
    },
    // Dummy documents: we only keep file metadata, not the file itself.
    docs: [
      {
        kind: String,
        fileName: String,
        mimeType: String,
        sizeBytes: Number,
        _id: false,
      },
    ],
    approved: { type: Boolean, default: false },
    status: { type: String, enum: ['OFFLINE', 'ONLINE', 'ON_TRIP'], default: 'OFFLINE' },
    hubId: { type: String, enum: ['gla-university', 'janam-bhoomi', 'chhatikara'] },
    // GeoJSON point, [lng, lat]. `default: undefined` stops Mongoose saving an empty
    // coordinates array, which the 2dsphere index would reject.
    location: {
      type: { type: String, enum: ['Point'] },
      coordinates: { type: [Number], default: undefined },
    },
    lastSeenAt: Date,
    currentRideId: { type: mongoose.Schema.Types.ObjectId, ref: 'Ride', default: null },
    stats: {
      cancelRate: { type: Number, default: 0 },
    },
  },
  { timestamps: true },
);

captainSchema.index({ location: '2dsphere' }); // needed for $geoNear matching in Phase 2
captainSchema.index({ status: 1 });

export const Captain = mongoose.model('Captain', captainSchema);
