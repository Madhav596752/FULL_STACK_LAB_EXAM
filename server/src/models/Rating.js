import mongoose from 'mongoose';

const ratingSchema = new mongoose.Schema(
  {
    rideId: { type: mongoose.Schema.Types.ObjectId, ref: 'Ride', required: true },
    from: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    to: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    stars: { type: Number, required: true, min: 1, max: 5 },
    comment: { type: String, maxlength: 300 },
  },
  { timestamps: true },
);

// Each side can rate a ride only once.
ratingSchema.index({ rideId: 1, from: 1 }, { unique: true });

export const Rating = mongoose.model('Rating', ratingSchema);
