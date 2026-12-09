import { z } from 'zod';

export const registerSchema = z.object({
  name: z.string().trim().min(2, 'Name is too short').max(60),
  email: z.string().trim().toLowerCase().email('Enter a valid email'),
  phone: z
    .string()
    .trim()
    .regex(/^\d{10}$/, 'Phone must be 10 digits'),
  // bcrypt only reads the first 72 bytes, so we cap the length there.
  password: z.string().min(8, 'Password must be at least 8 characters').max(72),
  role: z.enum(['RIDER', 'CAPTAIN']), // ADMIN can only be seeded
});

export const loginSchema = z.object({
  email: z.string().trim().min(1, 'Enter your email or admin username').max(254),
  password: z.string().min(1, 'Password is required').max(72),
});
