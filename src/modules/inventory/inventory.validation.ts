import { z } from 'zod';

export const updateInventoryStatusSchema = z.object({
  body: z.object({
    status: z.enum(['AVAILABLE', 'DAMAGED']),
  }),
});