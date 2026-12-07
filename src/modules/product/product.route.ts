import { Router } from 'express';
import { auth, validateRequest } from '../../middlewares/index.js';
import { createProductSchema, updateProductSchema } from './product.validation.js';
import { ProductController } from './product.controller.js';

const router = Router();

router.post('/', auth('OWNER', 'STAFF'), validateRequest(createProductSchema), ProductController.create);
router.get('/', auth('OWNER', 'STAFF'), ProductController.getAll);
router.get('/:id', auth('OWNER', 'STAFF'), ProductController.getById);
router.patch('/:id', auth('OWNER', 'STAFF'), validateRequest(updateProductSchema), ProductController.update);
router.delete('/:id', auth('OWNER'), ProductController.remove);

export const ProductRoutes = router;
