import { z } from 'zod';

const rideId = z.string().regex(/^[\da-f]{24}$/i);

export const requestRideSchema = z.object({
  estimateId: rideId,
  paymentMethod: z.enum(['WALLET', 'CASH']),
});

export const rideParamsSchema = z.object({ id: rideId });
