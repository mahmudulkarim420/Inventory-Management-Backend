import { PaymentMethod, Prisma } from '@prisma/client';
import prisma from '../../config/prisma.js';
import {
  AppError,
  buildPaginationMeta,
  computeSaleStatus,
  parseDateRange,
  parsePagination,
  roundMoney,
} from '../../utils/index.js';

type TCreateSupplierPaymentInput = {
  purchaseId: string;
  amount: number;
  paymentMethod?: PaymentMethod;
  paymentDate?: string;
  notes?: string;
};

const recordDuePayment = async (payload: TCreateSupplierPaymentInput) => {
  const amount = roundMoney(payload.amount);
  if (amount <= 0) {
    throw new AppError(400, 'Payment amount must be greater than 0');
  }

  return prisma.$transaction(async (tx: Prisma.TransactionClient) => {
    // Row-level lock on the target Purchase prevents concurrent overpayment races
    const rows = await tx.$queryRaw<
      Array<{
        id: string;
        supplierId: string;
        totalAmount: Prisma.Decimal;
        paidAmount: Prisma.Decimal;
        dueAmount: Prisma.Decimal;
      }>
    >`SELECT id, "supplierId", "totalAmount", "paidAmount", "dueAmount" FROM "Purchase" WHERE id = ${payload.purchaseId} FOR UPDATE`;

    const purchase = rows[0];
    if (!purchase) {
      throw new AppError(404, 'Purchase record not found');
    }

    const currentDue = roundMoney(purchase.dueAmount);
    if (currentDue <= 0) {
      throw new AppError(400, 'This purchase is already fully paid');
    }

    if (amount > currentDue) {
      throw new AppError(400, `Payment amount exceeds remaining due (${currentDue})`);
    }

    const totalAmount = roundMoney(purchase.totalAmount);
    const newPaidAmount = roundMoney(Number(purchase.paidAmount) + amount);
    const newDueAmount = roundMoney(totalAmount - newPaidAmount);
    const status = computeSaleStatus(totalAmount, newPaidAmount);

    const payment = await tx.supplierPayment.create({
      data: {
        supplierId: purchase.supplierId,
        purchaseId: purchase.id,
        amount,
        paymentMethod: payload.paymentMethod || 'CASH',
        paymentDate: payload.paymentDate ? new Date(payload.paymentDate) : new Date(),
        notes: payload.notes,
      },
      include: {
        supplier: { select: { id: true, name: true, phone: true } },
        purchase: { select: { id: true, invoiceNumber: true } },
      },
    });

    const updatedPurchase = await tx.purchase.update({
      where: { id: purchase.id },
      data: {
        paidAmount: newPaidAmount,
        dueAmount: newDueAmount,
        status,
      },
      select: {
        id: true,
        invoiceNumber: true,
        totalAmount: true,
        paidAmount: true,
        dueAmount: true,
        status: true,
      },
    });

    return { payment, updatedPurchase };
  });
};

const getAllSupplierPayments = async (query: {
  supplierId?: string;
  purchaseId?: string;
  search?: string;
  startDate?: string;
  endDate?: string;
  page?: string;
  limit?: string;
}) => {
  const { page, limit, skip } = parsePagination(query);
  const search = query.search?.trim();
  const dateRange = parseDateRange(query.startDate, query.endDate);

  const where: Prisma.SupplierPaymentWhereInput = {
    ...(query.supplierId && { supplierId: query.supplierId }),
    ...(query.purchaseId && { purchaseId: query.purchaseId }),
    ...(dateRange && { paymentDate: dateRange }),
    ...(search && {
      OR: [
        { notes: { contains: search, mode: 'insensitive' } },
        { supplier: { name: { contains: search, mode: 'insensitive' } } },
        { supplier: { phone: { contains: search, mode: 'insensitive' } } },
        { purchase: { invoiceNumber: { contains: search, mode: 'insensitive' } } },
      ],
    }),
  };

  const [data, total] = await Promise.all([
    prisma.supplierPayment.findMany({
      where,
      skip,
      take: limit,
      select: {
        id: true,
        amount: true,
        paymentMethod: true,
        paymentDate: true,
        notes: true,
        createdAt: true,
        supplier: { select: { id: true, name: true, phone: true } },
        purchase: {
          select: {
            id: true,
            invoiceNumber: true,
            totalAmount: true,
            paidAmount: true,
            dueAmount: true,
            status: true,
          },
        },
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    }),
    prisma.supplierPayment.count({ where }),
  ]);

  return { data, meta: buildPaginationMeta(page, limit, total) };
};

type TCreateBulkSupplierPaymentInput = {
  supplierId: string;
  amount: number;
  paymentMethod?: PaymentMethod;
  method?: PaymentMethod;
  paymentDate?: string;
  notes?: string;
  note?: string;
};

const recordBulkDuePayment = async (payload: TCreateBulkSupplierPaymentInput) => {
  const amount = roundMoney(payload.amount);
  if (amount <= 0) {
    throw new AppError(400, 'Payment amount must be greater than 0');
  }

  const paymentMethod: PaymentMethod = payload.paymentMethod || payload.method || 'CASH';
  const paymentDate = payload.paymentDate ? new Date(payload.paymentDate) : new Date();
  const noteText = (payload.notes || payload.note || '').trim();
  const finalNotes = noteText ? `Bulk due payment - ${noteText}` : 'Bulk due payment';

  return prisma.$transaction(
    async (tx: Prisma.TransactionClient) => {
      const supplier = await tx.supplier.findUnique({
        where: { id: payload.supplierId },
        select: { id: true, name: true, phone: true },
      });
      if (!supplier) {
        throw new AppError(404, 'Supplier not found');
      }

      // Row-lock all unpaid/partial purchases oldest-first (FIFO)
      const purchases = await tx.$queryRaw<
        Array<{
          id: string;
          invoiceNumber: string | null;
          totalAmount: Prisma.Decimal;
          paidAmount: Prisma.Decimal;
          dueAmount: Prisma.Decimal;
        }>
      >`
        SELECT id, "invoiceNumber", "totalAmount", "paidAmount", "dueAmount"
        FROM "Purchase"
        WHERE "supplierId" = ${payload.supplierId} AND "dueAmount" > 0
        ORDER BY "purchaseDate" ASC, "createdAt" ASC
        FOR UPDATE
      `;

      const totalDue = roundMoney(purchases.reduce((sum, pur) => sum + Number(pur.dueAmount), 0));
      if (totalDue <= 0) {
        throw new AppError(400, 'This supplier has no outstanding due');
      }
      if (amount > totalDue) {
        throw new AppError(400, `Payment amount exceeds total supplier due (${totalDue})`);
      }

      let remaining = amount;
      const allocations: Array<{
        purchaseId: string;
        invoiceNumber: string | null;
        paymentId: string;
        allocatedAmount: number;
        newPaidAmount: number;
        newDueAmount: number;
        status: string;
      }> = [];

      for (const pur of purchases) {
        if (remaining <= 0) break;

        const purDue = roundMoney(pur.dueAmount);
        const payHere = roundMoney(Math.min(remaining, purDue));
        if (payHere <= 0) continue;

        const totalAmount = roundMoney(pur.totalAmount);
        const newPaidAmount = roundMoney(Number(pur.paidAmount) + payHere);
        const newDueAmount = roundMoney(Math.max(0, totalAmount - newPaidAmount));
        const status = computeSaleStatus(totalAmount, newPaidAmount);

        const payment = await tx.supplierPayment.create({
          data: {
            supplierId: payload.supplierId,
            purchaseId: pur.id,
            amount: payHere,
            paymentMethod,
            paymentDate,
            notes: finalNotes,
          },
          select: { id: true },
        });

        await tx.purchase.update({
          where: { id: pur.id },
          data: {
            paidAmount: newPaidAmount,
            dueAmount: newDueAmount,
            status,
          },
        });

        allocations.push({
          purchaseId: pur.id,
          invoiceNumber: pur.invoiceNumber,
          paymentId: payment.id,
          allocatedAmount: payHere,
          newPaidAmount,
          newDueAmount,
          status,
        });

        remaining = roundMoney(remaining - payHere);
      }

      return {
        supplier,
        allocatedCount: allocations.length,
        totalAllocated: amount,
        remainingTotalDue: roundMoney(totalDue - amount),
        allocations,
      };
    },
    { maxWait: 10000, timeout: 20000 },
  );
};

export const SupplierPaymentService = {
  recordDuePayment,
  recordBulkDuePayment,
  getAllSupplierPayments,
};
