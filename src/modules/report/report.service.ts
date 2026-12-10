import prisma from '../../config/prisma.js';
import { roundMoney } from '../../utils/index.js';

const getDashboardSummary = async () => {
  const [salesAgg, purchasesAgg, expensesAgg, availableItems] = await Promise.all([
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
    prisma.inventoryItem.findMany({
      where: { status: 'AVAILABLE' },
      select: { condition: true, purchasePrice: true },
    }),
  ]);

  const newStockItems = availableItems.filter((i) => i.condition === 'NEW');
  const usedStockItems = availableItems.filter((i) => i.condition === 'USED');

  const newStockValue = roundMoney(
    newStockItems.reduce((sum, i) => sum + Number(i.purchasePrice), 0),
  );
  const usedStockValue = roundMoney(
    usedStockItems.reduce((sum, i) => sum + Number(i.purchasePrice), 0),
  );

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
      totalAvailableUnits: availableItems.length,
      newUnits: newStockItems.length,
      usedUnits: usedStockItems.length,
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

  const [sales, expensesAgg] = await Promise.all([
    prisma.sale.findMany({
      where: {
        ...(dateFilter && { saleDate: dateFilter }),
      },
      select: {
        id: true,
        subTotal: true,
        discount: true,
        totalAmount: true,
        items: {
          select: {
            unitCost: true,
          },
        },
      },
    }),
    prisma.expense.aggregate({
      where: {
        ...(dateFilter && { expenseDate: dateFilter }),
      },
      _sum: { amount: true },
    }),
  ]);

  let totalGrossSales = 0;
  let totalDiscount = 0;
  let netSales = 0;
  let costOfGoodsSold = 0;

  for (const sale of sales) {
    totalGrossSales = roundMoney(totalGrossSales + Number(sale.subTotal));
    totalDiscount = roundMoney(totalDiscount + Number(sale.discount));
    netSales = roundMoney(netSales + Number(sale.totalAmount));

    for (const item of sale.items) {
      costOfGoodsSold = roundMoney(costOfGoodsSold + Number(item.unitCost));
    }
  }

  const grossProfit = roundMoney(netSales - costOfGoodsSold);
  const totalExpenses = roundMoney(expensesAgg._sum.amount || 0);
  const netProfit = roundMoney(grossProfit - totalExpenses);

  return {
    period: {
      startDate: query.startDate || 'ALL_TIME',
      endDate: query.endDate || 'PRESENT',
    },
    summary: {
      invoiceCount: sales.length,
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
