import { z } from 'zod';

const purchaseItemSchema = z
  .object({
    productId: z.string().uuid('Invalid product ID'),
    isSerialized: z.boolean().default(true),
    serialNumber: z.string().trim().optional(),
    quantity: z
      .number()
      .int('Quantity must be an integer')
      .min(1, 'Quantity must be at least 1')
      .default(1),
    condition: z.enum(['NEW', 'USED']).default('NEW'),
    purchasePrice: z.number().positive('Purchase price must be greater than 0'),
    warrantyDays: z.number().int().nonnegative().optional(),
  })
  .superRefine((item, ctx) => {
    if (item.isSerialized) {
      if (!item.serialNumber || item.serialNumber.trim().length < 2) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['serialNumber'],
          message: 'Serial number (min 2 characters) is required for serialized items',
        });
      }
      if (item.quantity !== 1) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['quantity'],
          message: 'Quantity must be 1 for serialized items',
        });
      }
    }
  });

export const createPurchaseSchema = z.object({
  body: z.object({
    supplierId: z.string().uuid('Invalid supplier ID'),
    invoiceNumber: z.string().optional(),
    purchaseDate: z.string().datetime().optional(),
    notes: z.string().optional(),
    items: z.array(purchaseItemSchema).min(1, 'At least one item is required for a purchase'),
  }),
});
