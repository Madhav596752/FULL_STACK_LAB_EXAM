import { z } from 'zod';

// Onboarding arrives as multipart/form-data, so every field is a plain string.
export const onboardSchema = z.object({
  vehicleNumber: z.string().trim().min(4, 'Enter the vehicle number').max(15),
  vehicleModel: z.string().trim().min(2, 'Enter the bike model').max(40),
  vehicleColour: z.string().trim().min(2, 'Enter the bike colour').max(20),
});

export const statusSchema = z.object({
  status: z.enum(['ONLINE', 'OFFLINE']),
  hubId: z.enum(['gla-university', 'janam-bhoomi', 'chhatikara']).optional(),
}).refine((data) => data.status !== 'ONLINE' || data.hubId, {
  message: 'Select a hub before going online',
  path: ['hubId'],
});

// Same checks are used for socket location events.
export const locationSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  heading: z.number().min(0).max(360).nullish(),
  speed: z.number().min(0).nullish(),
});
