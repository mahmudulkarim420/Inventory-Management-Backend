import prisma from '../../config/prisma.js';
import { AppError } from '../../utils/index.js';

type TCreateExpenseInput = {
  title: string;
  category: string;
  amount: number;
  expenseDate?: string;
  notes?: string;
};

const createExpense = async (userId: string, payload: TCreateExpenseInput) => {
  return prisma.expense.create({
    data: {
      title: payload.title,
      category: payload.category.toUpperCase(),
      amount: payload.amount,
      expenseDate: payload.expenseDate ? new Date(payload.expenseDate) : new Date(),
      notes: payload.notes,
      createdById: userId,
    },
    include: {
      createdBy: { select: { id: true, name: true, role: true } },
    },
  });
};

const getAllExpenses = async (query: {
  category?: string;
  startDate?: string;
  endDate?: string;
}) => {
  return prisma.expense.findMany({
    where: {
      ...(query.category && { category: query.category.toUpperCase() }),
      ...(query.startDate || query.endDate
        ? {
            expenseDate: {
              ...(query.startDate && { gte: new Date(query.startDate) }),
              ...(query.endDate && { lte: new Date(query.endDate) }),
            },
          }
        : {}),
    },
    include: {
      createdBy: { select: { id: true, name: true } },
    },
    orderBy: { expenseDate: 'desc' },
  });
};

const deleteExpense = async (id: string) => {
  const existing = await prisma.expense.findUnique({ where: { id } });
  if (!existing) throw new AppError(404, 'Expense record not found');
  return prisma.expense.delete({ where: { id } });
};

export const ExpenseService = { createExpense, getAllExpenses, deleteExpense };
