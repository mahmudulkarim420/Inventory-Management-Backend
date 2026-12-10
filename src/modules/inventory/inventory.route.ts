import { Router } from 'express';
import { auth, validateRequest } from '../../middlewares/index.js';
import { updateInventoryStatusSchema } from './inventory.validation.js';
import { InventoryController } from './inventory.controller.js';

const router = Router();

router.get('/', auth('OWNER'), InventoryController.getAll);
router.get('/serial/:serialNumber', auth('OWNER'), InventoryController.getBySerial);
router.patch(
  '/:id/status',
  auth('OWNER'),
  validateRequest(updateInventoryStatusSchema),
  InventoryController.updateStatus,
);

export const InventoryRoutes = router;
