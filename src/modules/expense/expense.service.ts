import { Prisma } from '@prisma/client';
import prisma from '../../config/prisma.js';
import { AppError, buildPaginationMeta, parsePagination, roundMoney } from '../../utils/index.js';

type TCreateExpenseInput = {
  title: string;
  category: string;
  amount: number;
  expenseDate?: string;
  notes?: string;
};

const createExpense = async (userId: string, payload: TCreateExpenseInput) => {
  const amount = roundMoney(payload.amount);
  if (amount <= 0) {
    throw new AppError(400, 'Expense amount must be greater than 0');
  }

  return prisma.expense.create({
    data: {
      title: payload.title.trim(),
      category: payload.category.trim().toUpperCase(),
      amount,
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
  search?: string;
  startDate?: string;
  endDate?: string;
  page?: string;
  limit?: string;
}) => {
  const { page, limit, skip } = parsePagination(query);
  const search = query.search?.trim();

  const where: Prisma.ExpenseWhereInput = {
    ...(query.category && { category: query.category.trim().toUpperCase() }),
    ...(search && {
      OR: [
        { title: { contains: search, mode: 'insensitive' } },
        { category: { contains: search, mode: 'insensitive' } },
        { notes: { contains: search, mode: 'insensitive' } },
      ],
    }),
    ...(query.startDate || query.endDate
      ? {
          expenseDate: {
            ...(query.startDate && { gte: new Date(query.startDate) }),
            ...(query.endDate && { lte: new Date(query.endDate) }),
          },
        }
      : {}),
  };

  const [data, total] = await Promise.all([
    prisma.expense.findMany({
      where,
      skip,
      take: limit,
      select: {
        id: true,
        title: true,
        category: true,
        amount: true,
        expenseDate: true,
        notes: true,
        createdAt: true,
        createdBy: { select: { id: true, name: true } },
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    }),
    prisma.expense.count({ where }),
  ]);

  return { data, meta: buildPaginationMeta(page, limit, total) };
};

const deleteExpense = async (id: string) => {
  const existing = await prisma.expense.findUnique({ where: { id } });
  if (!existing) throw new AppError(404, 'Expense record not found');
  return prisma.expense.delete({ where: { id } });
};

export const ExpenseService = { createExpense, getAllExpenses, deleteExpense };
