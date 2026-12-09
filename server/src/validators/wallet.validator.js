import { z } from 'zod';

// Integer paise only (SPEC rule 7). Rs 1 to Rs 10,000 per top-up.
export const topupSchema = z.object({
  amountPaise: z.number().int().min(100).max(1000000),
});

export const ledgerQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  // Whitelist, so clients cannot sort on arbitrary fields.
  sort: z.enum(['-createdAt', 'createdAt', '-amount', 'amount']).default('-createdAt'),
});
