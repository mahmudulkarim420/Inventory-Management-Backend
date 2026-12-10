import { Request, Response } from 'express';
import { ItemStatus, ProductCondition } from '@prisma/client';
import { catchAsync, sendResponse } from '../../utils/index.js';
import { InventoryService } from './inventory.service.js';

const getAll = catchAsync(async (req: Request, res: Response) => {
  const result = await InventoryService.getInventoryItems(
    {
      productId: req.query.productId as string | undefined,
      condition: req.query.condition as ProductCondition | undefined,
      status: req.query.status as ItemStatus | undefined,
      search: req.query.search as string | undefined,
      page: req.query.page as string | undefined,
      limit: req.query.limit as string | undefined,
    },
    req.user?.role,
  );
  sendResponse(res, {
    statusCode: 200,
    success: true,
    message: 'Inventory items retrieved',
    meta: result.meta,
    data: result.data,
  });
});

const getBySerial = catchAsync(async (req: Request, res: Response) => {
  const serialNumber = req.params.serialNumber as string;
  const result = await InventoryService.getBySerialNumber(serialNumber, req.user?.role);
  sendResponse(res, {
    statusCode: 200,
    success: true,
    message: 'Inventory item retrieved',
    data: result,
  });
});

const updateStatus = catchAsync(async (req: Request, res: Response) => {
  const id = req.params.id as string;
  const result = await InventoryService.updateItemStatus(id, req.body.status);
  sendResponse(res, {
    statusCode: 200,
    success: true,
    message: 'Inventory item status updated',
    data: result,
  });
});

export const InventoryController = { getAll, getBySerial, updateStatus };
