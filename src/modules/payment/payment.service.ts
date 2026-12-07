import { PaymentMethod, Prisma } from '@prisma/client';
import prisma from '../../config/prisma.js';
import { AppError } from '../../utils/index.js';

type TCreatePaymentInput = {
  saleId: string;
  amount: number;
  paymentMethod?: PaymentMethod;
  paymentDate?: string;
  notes?: string;
};

const recordDuePayment = async (payload: TCreatePaymentInput) => {
  return prisma.$transaction(async (tx: Prisma.TransactionClient) => {
    const sale = await tx.sale.findUnique({ where: { id: payload.saleId } });
    if (!sale) {
      throw new AppError(404, 'Invoice / Sale not found');
    }

    const currentDue = Number(sale.dueAmount);
    if (currentDue <= 0) {
      throw new AppError(400, 'This invoice is already fully paid');
    }

    if (payload.amount > currentDue) {
      throw new AppError(400, `Payment amount exceeds remaining due (${currentDue})`);
    }

    const payment = await tx.customerPayment.create({
      data: {
        customerId: sale.customerId,
        saleId: sale.id,
        amount: payload.amount,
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
        paidAmount: { increment: payload.amount },
        dueAmount: { decrement: payload.amount },
      },
      select: {
        id: true,
        invoiceNumber: true,
        totalAmount: true,
        paidAmount: true,
        dueAmount: true,
      },
    });

    return { payment, updatedInvoice: updatedSale };
  });
};

const getAllPayments = async (query: { customerId?: string; saleId?: string }) => {
  return prisma.customerPayment.findMany({
    where: {
      ...(query.customerId && { customerId: query.customerId }),
      ...(query.saleId && { saleId: query.saleId }),
    },
    include: {
      customer: { select: { id: true, name: true, phone: true } },
      sale: { select: { id: true, invoiceNumber: true, totalAmount: true, dueAmount: true } },
    },
    orderBy: { paymentDate: 'desc' },
  });
};

export const PaymentService = { recordDuePayment, getAllPayments };
