import { Router } from 'express';
import { auth, validateRequest, idempotencyGuard } from '../../middlewares/index.js';
import { createPurchaseSchema } from './purchase.validation.js';
import { PurchaseController } from './purchase.controller.js';

const router = Router();

router.post('/', auth('OWNER', 'STAFF'), idempotencyGuard(), validateRequest(createPurchaseSchema), PurchaseController.create);
router.get('/', auth('OWNER', 'STAFF'), PurchaseController.getAll);
router.get('/:id', auth('OWNER', 'STAFF'), PurchaseController.getById);

export const PurchaseRoutes = router;
