import { Router } from 'express';
import { auth, validateRequest } from '../../middlewares/index.js';
import { createSupplierSchema, updateSupplierSchema } from './supplier.validation.js';
import { SupplierController } from './supplier.controller.js';

const router = Router();

router.post('/', auth('OWNER'), validateRequest(createSupplierSchema), SupplierController.create);
router.get('/', auth('OWNER'), SupplierController.getAll);
router.get('/:id', auth('OWNER'), SupplierController.getById);
router.patch('/:id', auth('OWNER'), validateRequest(updateSupplierSchema), SupplierController.update);
router.delete('/:id', auth('OWNER'), SupplierController.remove);

export const SupplierRoutes = router;
