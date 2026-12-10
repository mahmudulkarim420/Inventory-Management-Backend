import { Router } from 'express';
import { auth, validateRequest } from '../../middlewares/index.js';
import { createProductSchema, updateProductSchema } from './product.validation.js';
import { ProductController } from './product.controller.js';

const router = Router();

router.post('/', auth('OWNER'), validateRequest(createProductSchema), ProductController.create);
router.get('/', auth('OWNER'), ProductController.getAll);
router.get('/:id', auth('OWNER'), ProductController.getById);
router.patch('/:id', auth('OWNER'), validateRequest(updateProductSchema), ProductController.update);
router.delete('/:id', auth('OWNER'), ProductController.remove);

export const ProductRoutes = router;
