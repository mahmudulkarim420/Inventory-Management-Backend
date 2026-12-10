import { Router } from 'express';
import { auth, validateRequest, idempotencyGuard } from '../../middlewares/index.js';
import { createPaymentSchema } from './payment.validation.js';
import { PaymentController } from './payment.controller.js';

const router = Router();

router.post('/', auth('OWNER', 'STAFF'), idempotencyGuard(), validateRequest(createPaymentSchema), PaymentController.create);
router.get('/', auth('OWNER', 'STAFF'), PaymentController.getAll);

export const PaymentRoutes = router;
