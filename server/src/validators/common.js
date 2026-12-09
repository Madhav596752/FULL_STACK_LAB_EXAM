import { z } from 'zod';

// A map point sent by the client. Address is optional text for display only.
export const pointSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  address: z.string().trim().max(300).optional(),
});
