import { Request, Response } from 'express';
import { catchAsync, sendResponse } from '../../utils/index.js';
import { ExpenseService } from './expense.service.js';

const create = catchAsync(async (req: Request, res: Response) => {
  const result = await ExpenseService.createExpense(req.user!.id, req.body);
  sendResponse(res, {
    statusCode: 201,
    success: true,
    message: 'Expense recorded successfully',
    data: result,
  });
});

const getAll = catchAsync(async (req: Request, res: Response) => {
  const result = await ExpenseService.getAllExpenses(
    req.query as {
      category?: string;
      search?: string;
      startDate?: string;
      endDate?: string;
      page?: string;
      limit?: string;
    },
  );
  sendResponse(res, {
    statusCode: 200,
    success: true,
    message: 'Expenses retrieved successfully',
    meta: result.meta,
    data: result.data,
  });
});

const remove = catchAsync(async (req: Request, res: Response) => {
  const id = req.params.id as string;
  await ExpenseService.deleteExpense(id);
  sendResponse(res, {
    statusCode: 200,
    success: true,
    message: 'Expense deleted successfully',
  });
});

export const ExpenseController = { create, getAll, remove };
