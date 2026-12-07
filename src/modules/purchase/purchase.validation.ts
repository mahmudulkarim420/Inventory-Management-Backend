import { z } from 'zod';

const purchaseItemSchema = z.object({
  productId: z.string().uuid('Invalid product ID'),
  serialNumber: z.string().min(2, 'Serial number is required').trim(),
  condition: z.enum(['NEW', 'USED']).default('NEW'),
  purchasePrice: z.number().positive('Purchase price must be greater than 0'),
  warrantyDays: z.number().int().nonnegative().optional(),
});

export const createPurchaseSchema = z.object({
  body: z.object({
    supplierId: z.string().uuid('Invalid supplier ID'),
    invoiceNumber: z.string().optional(),
    purchaseDate: z.string().datetime().optional(),
    notes: z.string().optional(),
    items: z
      .array(purchaseItemSchema)
      .min(1, 'At least one item is required for a purchase'),
  }),
});