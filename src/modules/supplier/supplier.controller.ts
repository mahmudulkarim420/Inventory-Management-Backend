import { Request, Response } from 'express';
import { catchAsync, sendResponse } from '../../utils/index.js';
import { SupplierService } from './supplier.service.js';

const create = catchAsync(async (req: Request, res: Response) => {
  const result = await SupplierService.createSupplier(req.body);
  sendResponse(res, { statusCode: 201, success: true, message: 'Supplier created', data: result });
});

const getAll = catchAsync(async (req: Request, res: Response) => {
  const result = await SupplierService.getAllSuppliers(
    req.query as { search?: string; page?: string; limit?: string },
  );
  sendResponse(res, {
    statusCode: 200,
    success: true,
    message: 'Suppliers retrieved',
    meta: result.meta,
    data: result.data,
  });
});

const getById = catchAsync(async (req: Request, res: Response) => {
  const id = req.params.id as string;
  const result = await SupplierService.getSupplierById(id);
  sendResponse(res, { statusCode: 200, success: true, message: 'Supplier retrieved', data: result });
});

const update = catchAsync(async (req: Request, res: Response) => {
  const id = req.params.id as string;
  const result = await SupplierService.updateSupplier(id, req.body);
  sendResponse(res, { statusCode: 200, success: true, message: 'Supplier updated', data: result });
});

const remove = catchAsync(async (req: Request, res: Response) => {
  const id = req.params.id as string;
  await SupplierService.deleteSupplier(id);
  sendResponse(res, { statusCode: 200, success: true, message: 'Supplier deleted' });
});

export const SupplierController = { create, getAll, getById, update, remove };
