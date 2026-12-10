import { Router } from 'express';
import { auth, validateRequest, idempotencyGuard } from '../../middlewares/index.js';
import { createExpenseSchema } from './expense.validation.js';
import { ExpenseController } from './expense.controller.js';

const router = Router();

router.post('/', auth('OWNER', 'STAFF'), idempotencyGuard(), validateRequest(createExpenseSchema), ExpenseController.create);
router.get('/', auth('OWNER'), ExpenseController.getAll);
router.delete('/:id', auth('OWNER'), ExpenseController.remove);

export const ExpenseRoutes = router;
