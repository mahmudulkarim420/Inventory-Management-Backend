import { Router } from 'express';
import { auth, validateRequest, idempotencyGuard } from '../../middlewares/index.js';
import { createPaymentSchema } from './payment.validation.js';
import { PaymentController } from './payment.controller.js';

const router = Router();

router.post('/', auth('OWNER'), idempotencyGuard(), validateRequest(createPaymentSchema), PaymentController.create);
router.get('/', auth('OWNER'), PaymentController.getAll);

export const PaymentRoutes = router;
