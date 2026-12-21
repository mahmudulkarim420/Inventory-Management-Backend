import { Router } from 'express';
import { auth, idempotencyGuard, validateRequest } from '../../middlewares/index.js';
import {
  createBulkSupplierPaymentSchema,
  createSupplierPaymentSchema,
} from './supplierPayment.validation.js';
import { SupplierPaymentController } from './supplierPayment.controller.js';

const router = Router();

router.post(
  '/',
  auth('OWNER'),
  idempotencyGuard(),
  validateRequest(createSupplierPaymentSchema),
  SupplierPaymentController.create,
);
router.post(
  '/bulk',
  auth('OWNER'),
  idempotencyGuard(),
  validateRequest(createBulkSupplierPaymentSchema),
  SupplierPaymentController.createBulk,
);
router.get('/', auth('OWNER'), SupplierPaymentController.getAll);

export const SupplierPaymentRoutes = router;
