import { z } from 'zod';

const saleItemSchema = z.object({
  inventoryItemId: z.string().uuid('Invalid inventory item ID'),
  salePrice: z.number().positive('Sale price must be greater than 0'),
  quantity: z
    .number()
    .int('Quantity must be an integer')
    .min(1, 'Quantity must be at least 1')
    .default(1),
});

export const createSaleSchema = z.object({
  body: z.object({
    customerId: z.string().uuid('Invalid customer ID'),
    discount: z.number().min(0).default(0),
    paidAmount: z.number().min(0).default(0),
    paymentMethod: z.enum(['CASH', 'BKASH', 'NAGAD', 'BANK', 'CARD']).default('CASH'),
    saleDate: z.string().datetime().optional(),
    notes: z.string().optional(),
    items: z.array(saleItemSchema).min(1, 'At least one item is required for a sale'),
  }),
});
