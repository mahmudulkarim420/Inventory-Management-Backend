import { z } from 'zod';

const purchaseItemSchema = z.object({
  productId: z.string().uuid('Invalid product ID'),
  quantity: z
    .number()
    .int('Quantity must be an integer')
    .min(1, 'Quantity must be at least 1'),
  condition: z.enum(['NEW', 'USED']).default('NEW'),
  purchasePrice: z.number().positive('Purchase price must be greater than 0'),
});

export const createPurchaseSchema = z.object({
  body: z.object({
    supplierId: z.string().uuid('Invalid supplier ID'),
    invoiceNumber: z.string().optional(),
    paidAmount: z.number().min(0, 'Paid amount cannot be negative').default(0),
    paymentMethod: z.enum(['CASH', 'BKASH', 'NAGAD', 'BANK', 'CARD']).default('CASH'),
    purchaseDate: z.string().datetime().optional(),
    notes: z.string().optional(),
    items: z.array(purchaseItemSchema).min(1, 'At least one item is required for a purchase'),
  }),
});
