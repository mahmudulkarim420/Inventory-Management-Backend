import { z } from 'zod';

export const createSupplierPaymentSchema = z.object({
  body: z.object({
    purchaseId: z.string().uuid('Invalid purchase ID'),
    amount: z.number().positive('Payment amount must be greater than 0'),
    paymentMethod: z.enum(['CASH', 'BKASH', 'NAGAD', 'BANK', 'CARD']).default('CASH'),
    paymentDate: z.string().datetime().optional(),
    notes: z.string().optional(),
  }),
});
