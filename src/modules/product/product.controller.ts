import { Request, Response } from 'express';
import { catchAsync, sendResponse } from '../../utils/index.js';
import { ProductService } from './product.service.js';

const create = catchAsync(async (req: Request, res: Response) => {
  const result = await ProductService.createProduct(req.body);
  sendResponse(res, { statusCode: 201, success: true, message: 'Product created', data: result });
});

const getAll = catchAsync(async (req: Request, res: Response) => {
  const result = await ProductService.getAllProducts(
    req.query as {
      search?: string;
      category?: string;
      sort?: string;
      page?: string;
      limit?: string;
    },
  );
  sendResponse(res, {
    statusCode: 200,
    success: true,
    message: 'Products retrieved',
    meta: result.meta,
    data: result.data,
  });
});

const getById = catchAsync(async (req: Request, res: Response) => {
  const id = req.params.id as string;
  const result = await ProductService.getProductById(id);
  sendResponse(res, { statusCode: 200, success: true, message: 'Product retrieved', data: result });
});

const update = catchAsync(async (req: Request, res: Response) => {
  const id = req.params.id as string;
  const result = await ProductService.updateProduct(id, req.body);
  sendResponse(res, { statusCode: 200, success: true, message: 'Product updated', data: result });
});

const remove = catchAsync(async (req: Request, res: Response) => {
  const id = req.params.id as string;
  await ProductService.deleteProduct(id);
  sendResponse(res, { statusCode: 200, success: true, message: 'Product deleted' });
});

export const ProductController = { create, getAll, getById, update, remove };
