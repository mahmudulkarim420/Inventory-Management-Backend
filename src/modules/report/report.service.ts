import { Prisma } from '@prisma/client';
import prisma from '../../config/prisma.js';
import { parseDateRange, roundMoney, roundQty } from '../../utils/index.js';

type TStockValuationRow = {
  totalUnits: Prisma.Decimal;
  stockValuation: Prisma.Decimal;
};

type TCogsRow = {
  cogs: Prisma.Decimal;
};

const getDashboardSummary = async (query: { startDate?: string; endDate?: string } = {}) => {
  const dateFilter = parseDateRange(query.startDate, query.endDate);

  const [salesAgg, purchasesAgg, expensesAgg, stockRows] = await Promise.all([
    prisma.sale.aggregate({
      where: {
        ...(dateFilter && { saleDate: dateFilter }),
      },
      _sum: { totalAmount: true, paidAmount: true, dueAmount: true },
      _count: { id: true },
    }),
    prisma.purchase.aggregate({
      where: {
        ...(dateFilter && { purchaseDate: dateFilter }),
      },
      _sum: { totalAmount: true, paidAmount: true, dueAmount: true },
      _count: { id: true },
    }),
    prisma.expense.aggregate({
      where: {
        ...(dateFilter && { expenseDate: dateFilter }),
      },
      _sum: { amount: true },
      _count: { id: true },
    }),
    prisma.$queryRaw<TStockValuationRow[]>`
      SELECT
        COALESCE(SUM(quantity), 0)::numeric(14,3) AS "totalUnits",
        COALESCE(SUM("purchasePrice" * quantity), 0)::numeric(14,2) AS "stockValuation"
      FROM "InventoryItem"
      WHERE status = 'AVAILABLE'
    `,
  ]);

  const totalAvailableUnits = roundQty(stockRows[0]?.totalUnits ?? 0);
  const totalStockValuation = roundMoney(stockRows[0]?.stockValuation ?? 0);

  return {
    period: {
      startDate: query.startDate || 'ALL_TIME',
      endDate: query.endDate || 'PRESENT',
    },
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
      totalAvailableUnits,
      totalStockValuation,
    },
    expenses: {
      totalExpenseEntries: expensesAgg._count.id,
      totalExpenses: roundMoney(expensesAgg._sum.amount || 0),
    },
  };
};

const getProfitLossReport = async (query: { startDate?: string; endDate?: string }) => {
  const dateFilter = parseDateRange(query.startDate, query.endDate);

  const saleDateConditions: Prisma.Sql[] = [];
  if (dateFilter?.gte) {
    saleDateConditions.push(Prisma.sql`s."saleDate" >= ${dateFilter.gte}`);
  }
  if (dateFilter?.lte) {
    saleDateConditions.push(Prisma.sql`s."saleDate" <= ${dateFilter.lte}`);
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
      netSales,
      costOfGoodsSold,
      grossProfit,
      totalExpenses,
      netProfit,
    },
  };
};

export const ReportService = { getDashboardSummary, getProfitLossReport };
