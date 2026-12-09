import { z } from 'zod';

const rideId = z.string().regex(/^[\da-f]{24}$/i);

export const requestRideSchema = z.object({
  estimateId: rideId,
  paymentMethod: z.enum(['WALLET', 'CASH']),
});

export const rideParamsSchema = z.object({ id: rideId });

// OTP is exactly 4 digits. A string (not a number) so leading zeros like "0042" survive,
// and so an object such as { "$gt": "" } is rejected before it reaches Mongo.
export const startRideSchema = z.object({
  otp: z.string().regex(/^\d{4}$/, 'OTP must be 4 digits'),
});

export const rateRideSchema = z.object({
  stars: z.number().int().min(1).max(5),
  comment: z.string().trim().max(300).optional(),
});

export const listRidesQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  status: z
    .enum(['REQUESTED', 'ACCEPTED', 'ARRIVED', 'STARTED', 'COMPLETED', 'CANCELLED', 'NO_CAPTAIN'])
    .optional(),
});

export const trackParamsSchema = z.object({
  token: z.string().trim().regex(/^[\da-f]{32,128}$/i, 'Invalid tracking token'),
});
