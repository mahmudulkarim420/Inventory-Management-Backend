import { Router } from 'express';
import { auth, validateRequest } from '../../middlewares/index.js';
import { createCustomerSchema, updateCustomerSchema } from './customer.validation.js';
import { CustomerController } from './customer.controller.js';

const router = Router();

router.post('/', auth('OWNER', 'STAFF'), validateRequest(createCustomerSchema), CustomerController.create);
router.get('/', auth('OWNER', 'STAFF'), CustomerController.getAll);
router.get('/:id', auth('OWNER', 'STAFF'), CustomerController.getById);
router.patch('/:id', auth('OWNER', 'STAFF'), validateRequest(updateCustomerSchema), CustomerController.update);
router.delete('/:id', auth('OWNER'), CustomerController.remove);

export const CustomerRoutes = router;
