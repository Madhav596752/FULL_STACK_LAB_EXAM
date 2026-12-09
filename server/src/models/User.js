import mongoose from 'mongoose';

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    username: { type: String, lowercase: true, trim: true, unique: true, sparse: true },
    phone: { type: String, required: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    // select:false so the hash never leaks by accident. Login asks for it explicitly.
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: ['RIDER', 'CAPTAIN', 'ADMIN'], required: true },
    rating: {
      avg: { type: Number, default: 0 },
      count: { type: Number, default: 0 },
    },
    isActive: { type: Boolean, default: true },
    // Wallet balance in paise (integer). Every change must also write a Transaction row.
    walletPaise: { type: Number, default: 0 },
    cashDueFlag: { type: Boolean, default: false },
  },
  { timestamps: true },
);

export const User = mongoose.model('User', userSchema);
