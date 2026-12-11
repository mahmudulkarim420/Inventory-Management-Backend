import prisma from '../../config/prisma.js';
import { roundMoney } from '../../utils/index.js';

const getDashboardSummary = async () => {
  const [salesAgg, purchasesAgg, expensesAgg, stockGroups] = await Promise.all([
    prisma.sale.aggregate({
      _sum: { totalAmount: true, paidAmount: true, dueAmount: true },
      _count: { id: true },
    }),
    prisma.purchase.aggregate({
      _sum: { totalAmount: true },
      _count: { id: true },
    }),
    prisma.expense.aggregate({
      _sum: { amount: true },
      _count: { id: true },
    }),
    prisma.inventoryItem.groupBy({
      by: ['condition'],
      where: { status: 'AVAILABLE' },
      _sum: { purchasePrice: true },
      _count: { _all: true },
    }),
  ]);

  const newGroup = stockGroups.find((g) => g.condition === 'NEW');
  const usedGroup = stockGroups.find((g) => g.condition === 'USED');

  const newUnits = newGroup?._count._all ?? 0;
  const usedUnits = usedGroup?._count._all ?? 0;
  const newStockValue = roundMoney(newGroup?._sum.purchasePrice ?? 0);
  const usedStockValue = roundMoney(usedGroup?._sum.purchasePrice ?? 0);

  return {
    sales: {
      totalInvoices: salesAgg._count.id,
      totalRevenue: roundMoney(salesAgg._sum.totalAmount || 0),
      totalCollected: roundMoney(salesAgg._sum.paidAmount || 0),
      totalCustomerDue: roundMoney(salesAgg._sum.dueAmount || 0),
    },
    purchases: {
      totalPurchases: purchasesAgg._count.id,
      totalPurchaseCost: roundMoney(purchasesAgg._sum.totalAmount || 0),
    },
    stock: {
      totalAvailableUnits: newUnits + usedUnits,
      newUnits,
      usedUnits,
      totalStockValuation: roundMoney(newStockValue + usedStockValue),
      newStockValuation: newStockValue,
      usedStockValuation: usedStockValue,
    },
    expenses: {
      totalExpenseEntries: expensesAgg._count.id,
      totalExpenses: roundMoney(expensesAgg._sum.amount || 0),
    },
  };
};

const getProfitLossReport = async (query: { startDate?: string; endDate?: string }) => {
  const dateFilter =
    query.startDate || query.endDate
      ? {
          gte: query.startDate ? new Date(query.startDate) : undefined,
          lte: query.endDate ? new Date(query.endDate) : undefined,
        }
      : undefined;

  const [salesAgg, cogsAgg, expensesAgg] = await Promise.all([
    prisma.sale.aggregate({
      where: {
        ...(dateFilter && { saleDate: dateFilter }),
      },
      _sum: {
        subTotal: true,
        discount: true,
        totalAmount: true,
      },
      _count: { id: true },
    }),
    prisma.saleItem.aggregate({
      where: {
        ...(dateFilter && { sale: { saleDate: dateFilter } }),
      },
      _sum: {
        unitCost: true,
      },
    }),
    prisma.expense.aggregate({
      where: {
        ...(dateFilter && { expenseDate: dateFilter }),
      },
      _sum: { amount: true },
    }),
  ]);

  const totalGrossSales = roundMoney(salesAgg._sum.subTotal || 0);
  const totalDiscount = roundMoney(salesAgg._sum.discount || 0);
  const netSales = roundMoney(salesAgg._sum.totalAmount || 0);
  const costOfGoodsSold = roundMoney(cogsAgg._sum.unitCost || 0);
  const grossProfit = roundMoney(netSales - costOfGoodsSold);
  const totalExpenses = roundMoney(expensesAgg._sum.amount || 0);
  const netProfit = roundMoney(grossProfit - totalExpenses);

  return {
    period: {
      startDate: query.startDate || 'ALL_TIME',
      endDate: query.endDate || 'PRESENT',
    },
    summary: {
      invoiceCount: salesAgg._count.id,
      totalGrossSales,
      totalDiscount,
      netSales,
      costOfGoodsSold,
      grossProfit,
      totalExpenses,
      netProfit,
    },
  };
};

export const ReportService = { getDashboardSummary, getProfitLossReport };
