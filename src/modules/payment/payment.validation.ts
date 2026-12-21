import { z } from 'zod';

const paymentMethodEnum = z.enum(['CASH', 'BKASH', 'NAGAD', 'BANK', 'CARD']);

export const createPaymentSchema = z.object({
  body: z.object({
    saleId: z.string().uuid('Invalid sale / invoice ID'),
    amount: z.number().positive('Payment amount must be greater than 0'),
    paymentMethod: paymentMethodEnum.default('CASH'),
    paymentDate: z.string().datetime().optional(),
    notes: z.string().optional(),
  }),
});

export const createBulkPaymentSchema = z.object({
  body: z.object({
    customerId: z.string().uuid('Invalid customer ID'),
    amount: z.number().positive('Payment amount must be greater than 0'),
    paymentMethod: paymentMethodEnum.optional(),
    method: paymentMethodEnum.optional(),
    paymentDate: z.string().datetime().optional(),
    notes: z.string().optional(),
    note: z.string().optional(),
  }),
});
