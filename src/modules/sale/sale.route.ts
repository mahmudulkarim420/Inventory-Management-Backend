import { Router } from 'express';
import { auth, validateRequest, idempotencyGuard } from '../../middlewares/index.js';
import { createSaleSchema } from './sale.validation.js';
import { SaleController } from './sale.controller.js';

const router = Router();

router.post('/', auth('OWNER', 'STAFF'), idempotencyGuard(), validateRequest(createSaleSchema), SaleController.create);
router.get('/', auth('OWNER', 'STAFF'), SaleController.getAll);
router.get('/:id', auth('OWNER', 'STAFF'), SaleController.getById);

export const SaleRoutes = router;
