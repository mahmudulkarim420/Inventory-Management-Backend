import { Request, Response } from 'express';
import { catchAsync, sendResponse } from '../../utils/index.js';
import { SupplierPaymentService } from './supplierPayment.service.js';

const create = catchAsync(async (req: Request, res: Response) => {
  const result = await SupplierPaymentService.recordDuePayment(req.body);
  sendResponse(res, {
    statusCode: 201,
    success: true,
    message: 'Supplier payment recorded successfully',
    data: result,
  });
});

const getAll = catchAsync(async (req: Request, res: Response) => {
  const result = await SupplierPaymentService.getAllSupplierPayments(
    req.query as {
      supplierId?: string;
      purchaseId?: string;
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
    message: 'Supplier payments retrieved successfully',
    meta: result.meta,
    data: result.data,
  });
});

const createBulk = catchAsync(async (req: Request, res: Response) => {
  const result = await SupplierPaymentService.recordBulkDuePayment(req.body);
  sendResponse(res, {
    statusCode: 201,
    success: true,
    message: 'Bulk supplier payment allocated successfully',
    data: result,
  });
});

export const SupplierPaymentController = { create, createBulk, getAll };
