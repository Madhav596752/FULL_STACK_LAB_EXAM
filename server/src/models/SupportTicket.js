import mongoose from 'mongoose';

const supportTicketSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    role: { type: String, enum: ['RIDER', 'CAPTAIN'], required: true },
    rideId: { type: mongoose.Schema.Types.ObjectId, ref: 'Ride' },
    category: {
      type: String,
      enum: ['PAYMENT', 'RIDE', 'CAPTAIN', 'ACCOUNT', 'OTHER'],
      required: true,
    },
    subject: { type: String, required: true, trim: true, maxlength: 100 },
    message: { type: String, required: true, trim: true, maxlength: 2000 },
    status: {
      type: String,
      enum: ['OPEN', 'IN_PROGRESS', 'RESOLVED'],
      default: 'OPEN',
    },
    adminNote: { type: String, trim: true, maxlength: 2000 },
  },
  { timestamps: true },
);

supportTicketSchema.index({ status: 1, createdAt: -1 });
supportTicketSchema.index({ userId: 1, createdAt: -1 });

export const SupportTicket = mongoose.model('SupportTicket', supportTicketSchema);
