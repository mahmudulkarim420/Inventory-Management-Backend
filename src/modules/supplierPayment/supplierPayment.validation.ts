import { z } from 'zod';

const paymentMethodEnum = z.enum(['CASH', 'BKASH', 'NAGAD', 'BANK', 'CARD']);

export const createSupplierPaymentSchema = z.object({
  body: z.object({
    purchaseId: z.string().uuid('Invalid purchase ID'),
    amount: z.number().positive('Payment amount must be greater than 0'),
    paymentMethod: paymentMethodEnum.default('CASH'),
    paymentDate: z.string().datetime().optional(),
    notes: z.string().optional(),
  }),
});

export const createBulkSupplierPaymentSchema = z.object({
  body: z.object({
    supplierId: z.string().uuid('Invalid supplier ID'),
    amount: z.number().positive('Payment amount must be greater than 0'),
    paymentMethod: paymentMethodEnum.optional(),
    method: paymentMethodEnum.optional(),
    paymentDate: z.string().datetime().optional(),
    notes: z.string().optional(),
    note: z.string().optional(),
  }),
});
