import { z } from 'zod';

const saleItemSchema = z.object({
  inventoryItemId: z.string().uuid('Invalid inventory item ID'),
  salePrice: z.number().positive('Sale price must be greater than 0'),
  quantity: z.number().positive('Quantity must be greater than 0').default(1),
});

export const createSaleSchema = z.object({
  body: z
    .object({
      customerId: z.string().uuid('Invalid customer ID').optional(),
      customerName: z.string().trim().min(1, 'Customer name is required').optional(),
      customerPhone: z.string().trim().optional(),
      customerAddress: z.string().trim().optional(),
      paidAmount: z.number().min(0).default(0),
      paymentMethod: z.enum(['CASH', 'BKASH', 'NAGAD', 'BANK', 'CARD']).default('CASH'),
      saleDate: z.string().datetime().optional(),
      notes: z.string().optional(),
      items: z.array(saleItemSchema).min(1, 'At least one item is required for a sale'),
    })
    .refine(
      (data) => Boolean(data.customerId || data.customerName || data.customerPhone),
      {
        message: 'Provide customerId or customer details (customerName / customerPhone)',
        path: ['customerId'],
      },
    ),
});

export const updateSaleSchema = z.object({
  body: z.object({
    customerId: z.string().uuid('Invalid customer ID').optional(),
    customerName: z.string().trim().min(1, 'Customer name is required').optional(),
    customerPhone: z.string().trim().optional(),
    customerAddress: z.string().trim().optional(),
    paidAmount: z.number().min(0, 'Paid amount cannot be negative').optional(),
    paymentMethod: z.enum(['CASH', 'BKASH', 'NAGAD', 'BANK', 'CARD']).optional(),
    saleDate: z.string().datetime().optional(),
    notes: z.string().optional(),
    items: z.array(saleItemSchema).min(1, 'At least one item is required for a sale'),
  }),
});
