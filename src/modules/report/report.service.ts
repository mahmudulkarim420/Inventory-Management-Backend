import prisma from '../../config/prisma.js';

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

  const newStockValue = newStockItems.reduce((sum, i) => sum + Number(i.purchasePrice), 0);
  const usedStockValue = usedStockItems.reduce((sum, i) => sum + Number(i.purchasePrice), 0);

  return {
    sales: {
      totalInvoices: salesAgg._count.id,
      totalRevenue: Number(salesAgg._sum.totalAmount || 0),
      totalCollected: Number(salesAgg._sum.paidAmount || 0),
      totalCustomerDue: Number(salesAgg._sum.dueAmount || 0),
    },
    purchases: {
      totalPurchases: purchasesAgg._count.id,
      totalPurchaseCost: Number(purchasesAgg._sum.totalAmount || 0),
    },
    stock: {
      totalAvailableUnits: availableItems.length,
      newUnits: newStockItems.length,
      usedUnits: usedStockItems.length,
      totalStockValuation: newStockValue + usedStockValue,
      newStockValuation: newStockValue,
      usedStockValuation: usedStockValue,
    },
    expenses: {
      totalExpenseEntries: expensesAgg._count.id,
      totalExpenses: Number(expensesAgg._sum.amount || 0),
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

  // Fetch sales in range with item costs & invoice discounts
  const sales = await prisma.sale.findMany({
    where: {
      ...(dateFilter && { saleDate: dateFilter }),
    },
    select: {
      id: true,
      invoiceNumber: true,
      subTotal: true,
      discount: true,
      totalAmount: true,
      saleDate: true,
      items: {
        select: {
          unitCost: true,
          salePrice: true,
        },
      },
    },
  });

  // Fetch expenses in range
  const expensesAgg = await prisma.expense.aggregate({
    where: {
      ...(dateFilter && { expenseDate: dateFilter }),
    },
    _sum: { amount: true },
  });

  let totalGrossSales = 0;
  let totalDiscount = 0;
  let netSales = 0;
  let costOfGoodsSold = 0; // Exact unitCost sum of sold serial units

  for (const sale of sales) {
    const saleSubTotal = Number(sale.subTotal);
    const saleDiscount = Number(sale.discount);
    const saleNet = Number(sale.totalAmount);

    totalGrossSales += saleSubTotal;
    totalDiscount += saleDiscount;
    netSales += saleNet;

    for (const item of sale.items) {
      costOfGoodsSold += Number(item.unitCost);
    }
  }

  // Gross Profit = Net Sales (after discount) - Actual Purchase Cost of Sold Units
  const grossProfit = netSales - costOfGoodsSold;
  const totalExpenses = Number(expensesAgg._sum.amount || 0);
  const netProfit = grossProfit - totalExpenses;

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
