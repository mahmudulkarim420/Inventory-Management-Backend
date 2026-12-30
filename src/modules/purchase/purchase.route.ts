import { Router } from 'express';
import { auth, validateRequest, idempotencyGuard } from '../../middlewares/index.js';
import { createPurchaseSchema, updatePurchaseSchema } from './purchase.validation.js';
import { PurchaseController } from './purchase.controller.js';

const router = Router();

router.post('/', auth('OWNER'), idempotencyGuard(), validateRequest(createPurchaseSchema), PurchaseController.create);
router.get('/', auth('OWNER'), PurchaseController.getAll);
router.get('/:id', auth('OWNER'), PurchaseController.getById);
router.put('/:id', auth('OWNER'), validateRequest(updatePurchaseSchema), PurchaseController.update);

export const PurchaseRoutes = router;
