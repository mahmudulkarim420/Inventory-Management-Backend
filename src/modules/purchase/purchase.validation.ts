import { z } from 'zod';

const purchaseItemSchema = z.object({
  productId: z.string().uuid('Invalid product ID'),
  quantity: z.number().positive('Quantity must be greater than 0'),
  purchasePrice: z.number().positive('Purchase price must be greater than 0'),
});

export const createPurchaseSchema = z.object({
  body: z
    .object({
      supplierId: z.string().uuid('Invalid supplier ID').optional(),
      supplierName: z.string().trim().min(1, 'Supplier name is required').optional(),
      supplierPhone: z.string().trim().optional(),
      supplierAddress: z.string().trim().optional(),
      invoiceNumber: z.string().optional(),
      paidAmount: z.number().min(0, 'Paid amount cannot be negative').default(0),
      paymentMethod: z.enum(['CASH', 'BKASH', 'NAGAD', 'BANK', 'CARD']).default('CASH'),
      purchaseDate: z.string().datetime().optional(),
      notes: z.string().optional(),
      items: z.array(purchaseItemSchema).min(1, 'At least one item is required for a purchase'),
    })
    .refine(
      (data) => Boolean(data.supplierId || data.supplierName || data.supplierPhone),
      {
        message: 'Provide supplierId or supplier details (supplierName / supplierPhone)',
        path: ['supplierId'],
      },
    ),
});

export const updatePurchaseSchema = z.object({
  body: z.object({
    supplierId: z.string().uuid('Invalid supplier ID').optional(),
    supplierName: z.string().trim().min(1, 'Supplier name is required').optional(),
    supplierPhone: z.string().trim().optional(),
    supplierAddress: z.string().trim().optional(),
    invoiceNumber: z.string().optional(),
    paidAmount: z.number().min(0, 'Paid amount cannot be negative').optional(),
    paymentMethod: z.enum(['CASH', 'BKASH', 'NAGAD', 'BANK', 'CARD']).optional(),
    purchaseDate: z.string().datetime().optional(),
    notes: z.string().optional(),
    items: z.array(purchaseItemSchema).min(1, 'At least one item is required for a purchase'),
  }),
});
