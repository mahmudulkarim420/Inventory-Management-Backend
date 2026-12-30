import { Request, Response } from 'express';
import { catchAsync, sendResponse } from '../../utils/index.js';
import { PurchaseService } from './purchase.service.js';

const create = catchAsync(async (req: Request, res: Response) => {
  const result = await PurchaseService.createPurchase(req.user!.id, req.body);
  sendResponse(res, {
    statusCode: 201,
    success: true,
    message: 'Purchase recorded and stock updated successfully',
    data: result,
  });
});

const getAll = catchAsync(async (req: Request, res: Response) => {
  const result = await PurchaseService.getAllPurchases(
    req.query as {
      supplierId?: string;
      dueOnly?: string;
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
    message: 'Purchases retrieved successfully',
    meta: result.meta,
    data: result.data,
  });
});

const getById = catchAsync(async (req: Request, res: Response) => {
  const id = req.params.id as string;
  const result = await PurchaseService.getPurchaseById(id);
  sendResponse(res, {
    statusCode: 200,
    success: true,
    message: 'Purchase details retrieved successfully',
    data: result,
  });
});

const update = catchAsync(async (req: Request, res: Response) => {
  const id = req.params.id as string;
  const result = await PurchaseService.updatePurchase(id, req.body);
  sendResponse(res, {
    statusCode: 200,
    success: true,
    message: 'Purchase updated successfully',
    data: result,
  });
});

export const PurchaseController = { create, getAll, getById, update };
