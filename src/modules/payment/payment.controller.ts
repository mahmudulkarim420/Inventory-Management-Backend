import { Request, Response } from 'express';
import { catchAsync, sendResponse } from '../../utils/index.js';
import { PaymentService } from './payment.service.js';

const create = catchAsync(async (req: Request, res: Response) => {
  const result = await PaymentService.recordDuePayment(req.body);
  sendResponse(res, {
    statusCode: 201,
    success: true,
    message: 'Customer payment recorded successfully',
    data: result,
  });
});

const getAll = catchAsync(async (req: Request, res: Response) => {
  const result = await PaymentService.getAllPayments(
    req.query as {
      customerId?: string;
      saleId?: string;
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
    message: 'Payments retrieved successfully',
    meta: result.meta,
    data: result.data,
  });
});

const createBulk = catchAsync(async (req: Request, res: Response) => {
  const result = await PaymentService.recordBulkDuePayment(req.body);
  sendResponse(res, {
    statusCode: 201,
    success: true,
    message: 'Bulk customer payment allocated successfully',
    data: result,
  });
});

export const PaymentController = { create, createBulk, getAll };
