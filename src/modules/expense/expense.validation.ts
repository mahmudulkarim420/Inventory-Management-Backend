import { z } from 'zod';

export const createExpenseSchema = z.object({
  body: z.object({
    title: z.string().min(2, 'Expense title is required'),
    category: z.string().min(2, 'Category is required'), // e.g., "RENT", "UTILITY", "SALARY", "MISC"
    amount: z.number().positive('Amount must be greater than 0'),
    expenseDate: z.string().datetime().optional(),
    notes: z.string().optional(),
  }),
});