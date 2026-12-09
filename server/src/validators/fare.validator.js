import { z } from 'zod';
import { pointSchema } from './common.js';

export const estimateSchema = z.object({
  pickup: pointSchema,
  drop: pointSchema,
});
