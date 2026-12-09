import { z } from 'zod';

const rideId = z.string().regex(/^[\da-f]{24}$/i);

export const createSupportTicketSchema = z.object({
  rideId: rideId.optional(),
  category: z.enum(['PAYMENT', 'RIDE', 'CAPTAIN', 'ACCOUNT', 'OTHER']),
  subject: z.string().trim().min(4).max(100),
  message: z.string().trim().min(10).max(2000),
});

export const supportListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

export const updateSupportTicketSchema = z.object({
  status: z.enum(['OPEN', 'IN_PROGRESS', 'RESOLVED']),
  adminNote: z.string().trim().max(2000).optional(),
});
