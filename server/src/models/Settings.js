import mongoose from 'mongoose';

// One single document that the admin edits. Money values are in paise.
const settingsSchema = new mongoose.Schema(
  {
    baseFare: { type: Number, default: 2000 }, // Rs 20
    perKm: { type: Number, default: 800 }, // Rs 8 per km
    perMin: { type: Number, default: 125 }, // Rs 1.25 per minute
    minFare: { type: Number, default: 3000 }, // Rs 30
    captainSharePct: { type: Number, default: 80 },
    surgeCap: { type: Number, default: 2 },
    cancelFee: { type: Number, default: 2000 }, // Rs 20
    // Rides are only allowed when pickup is inside this circle.
    serviceArea: {
      centerLat: { type: Number, default: 27.4924 },
      centerLng: { type: Number, default: 77.6737 },
      radiusKm: { type: Number, default: 30 },
    },
  },
  { timestamps: true },
);

export const Settings = mongoose.model('Settings', settingsSchema);
