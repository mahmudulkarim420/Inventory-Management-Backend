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
    req.query as { customerId?: string; saleId?: string },
  );
  sendResponse(res, {
    statusCode: 200,
    success: true,
    message: 'Payments retrieved successfully',
    data: result,
  });
});

export const PaymentController = { create, getAll };
