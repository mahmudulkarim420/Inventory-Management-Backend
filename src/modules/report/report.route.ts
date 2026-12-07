import { Router } from 'express';
import { auth } from '../../middlewares/index.js';
import { ReportController } from './report.controller.js';

const router = Router();

// Financial summary & profit/loss restricted to OWNER
router.get('/dashboard', auth('OWNER'), ReportController.dashboard);
router.get('/profit-loss', auth('OWNER'), ReportController.profitLoss);

export const ReportRoutes = router;
