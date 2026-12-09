import { z } from 'zod';

// Same rules as the server. The server always checks again, this only gives faster feedback.
export const loginSchema = z.object({
  email: z.string().trim().min(1, 'Enter your email or admin username'),
  password: z.string().min(1, 'Password is required'),
});

export const registerSchema = loginSchema.extend({
  email: z.string().trim().email('Enter a valid email'),
  name: z.string().trim().min(2, 'Name is too short'),
  phone: z
    .string()
    .trim()
    .regex(/^\d{10}$/, 'Phone must be 10 digits'),
  password: z.string().min(8, 'Password must be at least 8 characters'),
  role: z.enum(['RIDER', 'CAPTAIN']),
});

// Turns a zod error into { fieldName: 'message' } for inline display.
export function fieldErrors(error) {
  const errors = {};
  for (const issue of error.issues) errors[issue.path[0]] ??= issue.message;
  return errors;
}
