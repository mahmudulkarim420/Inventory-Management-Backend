import { z } from 'zod';

export const createProductSchema = z.object({
  body: z.object({
    name: z.string().min(2),
    category: z.string().min(2),
    brand: z.string().optional(),
    model: z.string().optional(),
    unit: z.enum(['PCS', 'KG']).default('PCS'),
    description: z.string().optional(),
  }),
});

export const updateProductSchema = z.object({
  body: z.object({
    name: z.string().min(2).optional(),
    category: z.string().min(2).optional(),
    brand: z.string().optional(),
    model: z.string().optional(),
    unit: z.enum(['PCS', 'KG']).optional(),
    description: z.string().optional(),
  }),
});
