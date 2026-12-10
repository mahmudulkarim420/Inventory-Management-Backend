import { Request, Response } from 'express';
import { catchAsync, sendResponse } from '../../utils/index.js';
import { CustomerService } from './customer.service.js';

const create = catchAsync(async (req: Request, res: Response) => {
  const result = await CustomerService.createCustomer(req.body);
  sendResponse(res, { statusCode: 201, success: true, message: 'Customer created', data: result });
});

const getAll = catchAsync(async (req: Request, res: Response) => {
  const result = await CustomerService.getAllCustomers(
    req.query as { search?: string; page?: string; limit?: string },
  );
  sendResponse(res, {
    statusCode: 200,
    success: true,
    message: 'Customers retrieved',
    meta: result.meta,
    data: result.data,
  });
});

const getById = catchAsync(async (req: Request, res: Response) => {
  const id = req.params.id as string;
  const result = await CustomerService.getCustomerById(id);
  sendResponse(res, { statusCode: 200, success: true, message: 'Customer retrieved', data: result });
});

const update = catchAsync(async (req: Request, res: Response) => {
  const id = req.params.id as string;
  const result = await CustomerService.updateCustomer(id, req.body);
  sendResponse(res, { statusCode: 200, success: true, message: 'Customer updated', data: result });
});

const remove = catchAsync(async (req: Request, res: Response) => {
  const id = req.params.id as string;
  await CustomerService.deleteCustomer(id);
  sendResponse(res, { statusCode: 200, success: true, message: 'Customer deleted' });
});

export const CustomerController = { create, getAll, getById, update, remove };
