import { z } from 'zod';

export const captainListQuery = z.object({
  approved: z.enum(['true', 'false']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const approvalSchema = z.object({
  approved: z.boolean(),
});

const pageOptions = {
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
};

export const adminRideQuery = z.object({
  ...pageOptions,
  status: z
    .enum(['REQUESTED', 'ACCEPTED', 'ARRIVED', 'STARTED', 'COMPLETED', 'CANCELLED'])
    .optional(),
});

export const transactionQuery = z.object({
  ...pageOptions,
  type: z
    .enum(['TOPUP', 'RIDE_PAYMENT', 'CAPTAIN_EARNING', 'PLATFORM_FEE', 'CANCEL_FEE', 'REFUND'])
    .optional(),
});

export const settingsUpdateSchema = z
  .object({
    baseFare: z.number().int().min(0).max(1000000).optional(),
    perKm: z.number().int().min(0).max(1000000).optional(),
    perMin: z.number().int().min(0).max(100000).optional(),
    minFare: z.number().int().min(0).max(1000000).optional(),
    captainSharePct: z.number().min(0).max(100).optional(),
    surgeCap: z.number().min(1).max(10).optional(),
    cancelFee: z.number().int().min(0).max(1000000).optional(),
    serviceArea: z
      .object({
        centerLat: z.number().min(-90).max(90),
        centerLng: z.number().min(-180).max(180),
        radiusKm: z.number().min(1).max(200),
      })
      .optional(),
  })
  .refine((data) => Object.keys(data).length > 0, 'At least one setting is required');

export const supportAdminQuery = z.object({
  ...pageOptions,
  status: z.enum(['OPEN', 'IN_PROGRESS', 'RESOLVED']).optional(),
});

export const adminIdParams = z.object({
  id: z.string().regex(/^[\da-f]{24}$/i),
});
