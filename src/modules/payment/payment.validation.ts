import { z } from 'zod';

export const createPaymentSchema = z.object({
  body: z.object({
    saleId: z.string().uuid('Invalid sale / invoice ID'),
    amount: z.number().positive('Payment amount must be greater than 0'),
    paymentMethod: z.enum(['CASH', 'BKASH', 'NAGAD', 'BANK', 'CARD']).default('CASH'),
    paymentDate: z.string().datetime().optional(),
    notes: z.string().optional(),
  }),
});