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

type TCreatePaymentInput = {
  saleId: string;
  amount: number;
  paymentMethod?: PaymentMethod;
  paymentDate?: string;
  notes?: string;
};

const recordDuePayment = async (payload: TCreatePaymentInput) => {
  const amount = roundMoney(payload.amount);
  if (amount <= 0) {
    throw new AppError(400, 'Payment amount must be greater than 0');
  }

  return prisma.$transaction(async (tx: Prisma.TransactionClient) => {
    // Row-level lock on the target Sale prevents concurrent overpayment races
    const rows = await tx.$queryRaw<
      Array<{
        id: string;
        customerId: string;
        totalAmount: Prisma.Decimal;
        paidAmount: Prisma.Decimal;
        dueAmount: Prisma.Decimal;
      }>
    >`SELECT id, "customerId", "totalAmount", "paidAmount", "dueAmount" FROM "Sale" WHERE id = ${payload.saleId} FOR UPDATE`;

    const sale = rows[0];
    if (!sale) {
      throw new AppError(404, 'Invoice / Sale not found');
    }

    const currentDue = roundMoney(sale.dueAmount);
    if (currentDue <= 0) {
      throw new AppError(400, 'This invoice is already fully paid');
    }

    if (amount > currentDue) {
      throw new AppError(400, `Payment amount exceeds remaining due (${currentDue})`);
    }

    const totalAmount = roundMoney(sale.totalAmount);
    const newPaidAmount = roundMoney(Number(sale.paidAmount) + amount);
    const newDueAmount = roundMoney(totalAmount - newPaidAmount);
    const status = computeSaleStatus(totalAmount, newPaidAmount);

    const payment = await tx.customerPayment.create({
      data: {
        customerId: sale.customerId,
        saleId: sale.id,
        amount,
        paymentMethod: payload.paymentMethod || 'CASH',
        paymentDate: payload.paymentDate ? new Date(payload.paymentDate) : new Date(),
        notes: payload.notes,
      },
      include: {
        customer: { select: { id: true, name: true, phone: true } },
        sale: { select: { id: true, invoiceNumber: true } },
      },
    });

    const updatedSale = await tx.sale.update({
      where: { id: sale.id },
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

    return { payment, updatedInvoice: updatedSale };
  });
};

const getAllPayments = async (query: {
  customerId?: string;
  saleId?: string;
  search?: string;
  startDate?: string;
  endDate?: string;
  page?: string;
  limit?: string;
}) => {
  const { page, limit, skip } = parsePagination(query);
  const search = query.search?.trim();
  const dateRange = parseDateRange(query.startDate, query.endDate);

  const where: Prisma.CustomerPaymentWhereInput = {
    ...(query.customerId && { customerId: query.customerId }),
    ...(query.saleId && { saleId: query.saleId }),
    ...(dateRange && { paymentDate: dateRange }),
    ...(search && {
      OR: [
        { notes: { contains: search, mode: 'insensitive' } },
        { customer: { name: { contains: search, mode: 'insensitive' } } },
        { customer: { phone: { contains: search, mode: 'insensitive' } } },
        { sale: { invoiceNumber: { contains: search, mode: 'insensitive' } } },
      ],
    }),
  };

  const [data, total] = await Promise.all([
    prisma.customerPayment.findMany({
      where,
      skip,
      take: limit,
      select: {
        id: true,
        amount: true,
        paymentMethod: true,
        paymentDate: true,
        notes: true,
        customer: { select: { id: true, name: true, phone: true } },
        sale: {
          select: {
            id: true,
            invoiceNumber: true,
            totalAmount: true,
            dueAmount: true,
            status: true,
          },
        },
      },
      orderBy: [{ paymentDate: 'desc' }, { id: 'desc' }],
    }),
    prisma.customerPayment.count({ where }),
  ]);

  return { data, meta: buildPaginationMeta(page, limit, total) };
};

export const PaymentService = { recordDuePayment, getAllPayments };
