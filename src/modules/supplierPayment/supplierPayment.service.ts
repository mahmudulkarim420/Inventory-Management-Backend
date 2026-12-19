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

export const SupplierPaymentService = { recordDuePayment, getAllSupplierPayments };
