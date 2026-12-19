import { Prisma, ProductCondition } from '@prisma/client';
import prisma from '../../config/prisma.js';
import { roundMoney, roundQty } from '../../utils/index.js';

type TStockValuationRow = {
  condition: ProductCondition;
  totalUnits: Prisma.Decimal;
  stockValuation: Prisma.Decimal;
};

type TCogsRow = {
  cogs: Prisma.Decimal;
};

const getDashboardSummary = async () => {
  const [salesAgg, purchasesAgg, expensesAgg, stockGroups] = await Promise.all([
    prisma.sale.aggregate({
      _sum: { totalAmount: true, paidAmount: true, dueAmount: true },
      _count: { id: true },
    }),
    prisma.purchase.aggregate({
      _sum: { totalAmount: true, paidAmount: true, dueAmount: true },
      _count: { id: true },
    }),
    prisma.expense.aggregate({
      _sum: { amount: true },
      _count: { id: true },
    }),
    prisma.$queryRaw<TStockValuationRow[]>`
      SELECT
        condition,
        COALESCE(SUM(quantity), 0)::numeric(14,3) AS "totalUnits",
        COALESCE(SUM("purchasePrice" * quantity), 0)::numeric(14,2) AS "stockValuation"
      FROM "InventoryItem"
      WHERE status = 'AVAILABLE'
      GROUP BY condition
    `,
  ]);

  const newGroup = stockGroups.find((g) => g.condition === 'NEW');
  const usedGroup = stockGroups.find((g) => g.condition === 'USED');

  const newUnits = roundQty(newGroup?.totalUnits ?? 0);
  const usedUnits = roundQty(usedGroup?.totalUnits ?? 0);
  const newStockValue = roundMoney(newGroup?.stockValuation ?? 0);
  const usedStockValue = roundMoney(usedGroup?.stockValuation ?? 0);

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
      totalSupplierPaid: roundMoney(purchasesAgg._sum.paidAmount || 0),
      totalSupplierDue: roundMoney(purchasesAgg._sum.dueAmount || 0),
    },
    stock: {
      totalAvailableUnits: roundQty(newUnits + usedUnits),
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
  const startDate = query.startDate ? new Date(query.startDate) : undefined;
  const endDate = query.endDate ? new Date(query.endDate) : undefined;

  const dateFilter =
    startDate || endDate
      ? {
          gte: startDate,
          lte: endDate,
        }
      : undefined;

  const saleDateConditions: Prisma.Sql[] = [];
  if (startDate) {
    saleDateConditions.push(Prisma.sql`s."saleDate" >= ${startDate}`);
  }
  if (endDate) {
    saleDateConditions.push(Prisma.sql`s."saleDate" <= ${endDate}`);
  }
  const cogsWhereClause =
    saleDateConditions.length > 0
      ? Prisma.sql`WHERE ${Prisma.join(saleDateConditions, ' AND ')}`
      : Prisma.empty;

  const [salesAgg, cogsRows, expensesAgg] = await Promise.all([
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
    prisma.$queryRaw<TCogsRow[]>`
      SELECT COALESCE(SUM(si."unitCost" * si.quantity), 0)::numeric(14,2) AS cogs
      FROM "SaleItem" si
      INNER JOIN "Sale" s ON s.id = si."saleId"
      ${cogsWhereClause}
    `,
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
  const costOfGoodsSold = roundMoney(cogsRows[0]?.cogs ?? 0);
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
