import { Request, Response } from 'express';
import { catchAsync, sendResponse } from '../../utils/index.js';
import { ReportService } from './report.service.js';

const dashboard = catchAsync(async (req: Request, res: Response) => {
  const result = await ReportService.getDashboardSummary(
    req.query as { startDate?: string; endDate?: string },
  );
  sendResponse(res, {
    statusCode: 200,
    success: true,
    message: 'Dashboard summary retrieved successfully',
    data: result,
  });
});

const profitLoss = catchAsync(async (req: Request, res: Response) => {
  const result = await ReportService.getProfitLossReport(
    req.query as { startDate?: string; endDate?: string }
  );
  sendResponse(res, {
    statusCode: 200,
    success: true,
    message: 'Profit & Loss report retrieved successfully',
    data: result,
  });
});

export const ReportController = { dashboard, profitLoss };
