import { Request, Response } from 'express';
import { catchAsync, sendResponse } from '../../utils/index.js';
import { SaleService } from './sale.service.js';

const create = catchAsync(async (req: Request, res: Response) => {
  const result = await SaleService.createSale(req.user!.id, req.body);
  sendResponse(res, {
    statusCode: 201,
    success: true,
    message: 'Sale completed and invoice generated',
    data: result,
  });
});

const getAll = catchAsync(async (req: Request, res: Response) => {
  const result = await SaleService.getAllSales(
    req.query as {
      customerId?: string;
      dueOnly?: string;
      startDate?: string;
      endDate?: string;
      page?: string;
      limit?: string;
    },
    req.user?.role,
  );
  sendResponse(res, {
    statusCode: 200,
    success: true,
    message: 'Sales retrieved successfully',
    meta: result.meta,
    data: result.data,
  });
});

const getById = catchAsync(async (req: Request, res: Response) => {
  const id = req.params.id as string;
  const result = await SaleService.getSaleById(id, req.user?.role);
  sendResponse(res, {
    statusCode: 200,
    success: true,
    message: 'Invoice retrieved successfully',
    data: result,
  });
});

export const SaleController = { create, getAll, getById };
