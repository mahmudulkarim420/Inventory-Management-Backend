import { PaymentMethod, Prisma } from '@prisma/client';
import prisma from '../../config/prisma.js';
import {
  AppError,
  buildPaginationMeta,
  computeSaleStatus,
  normalizeSerial,
  parsePagination,
  roundMoney,
} from '../../utils/index.js';

type TSaleItemInput = {
  serialNumber: string;
  salePrice: number;
};

type TCreateSaleInput = {
  customerId: string;
  discount?: number;
  paidAmount?: number;
  paymentMethod?: PaymentMethod;
  saleDate?: string;
  notes?: string;
  items: TSaleItemInput[];
};

const generateInvoiceNumber = async (tx: Prisma.TransactionClient): Promise<string> => {
  const now = new Date();
  const dateStr = now.toISOString().slice(0, 10).replace(/-/g, '');
  const prefix = `INV-${dateStr}-`;

  const lastSale = await tx.sale.findFirst({
    where: { invoiceNumber: { startsWith: prefix } },
    orderBy: { invoiceNumber: 'desc' },
    select: { invoiceNumber: true },
  });

  const nextSeq = lastSale ? parseInt(lastSale.invoiceNumber.split('-')[2], 10) + 1 : 1;
  return `${prefix}${String(nextSeq).padStart(4, '0')}`;
};

const createSale = async (userId: string, payload: TCreateSaleInput) => {
  // 1. Normalize & check duplicate serials in request
  const normalizedItems = payload.items.map((item) => ({
    serialNumber: normalizeSerial(item.serialNumber),
    salePrice: roundMoney(item.salePrice),
  }));
  const serials = normalizedItems.map((i) => i.serialNumber);

  if (new Set(serials).size !== serials.length) {
    throw new AppError(400, 'Duplicate serial numbers found in the sale request');
  }

  // 2. Calculate & validate monetary totals with 2-decimal precision
  const subTotal = roundMoney(normalizedItems.reduce((sum, item) => sum + item.salePrice, 0));
  const discount = roundMoney(payload.discount ?? 0);
  if (discount < 0 || discount > subTotal) {
    throw new AppError(400, 'Discount cannot be negative or exceed subtotal');
  }

  const totalAmount = roundMoney(subTotal - discount);
  const paidAmount = roundMoney(payload.paidAmount ?? 0);
  if (paidAmount < 0 || paidAmount > totalAmount) {
    throw new AppError(400, 'Paid amount cannot be negative or exceed total invoice amount');
  }
  const dueAmount = roundMoney(totalAmount - paidAmount);
  const status = computeSaleStatus(totalAmount, paidAmount);

  // 3. Atomic Transaction: Verify customer & stock in single batch -> Mark SOLD -> Create Sale & batch SaleItems
  return prisma.$transaction(
    async (tx: Prisma.TransactionClient) => {
      const [customer, inventoryItems] = await Promise.all([
        tx.customer.findUnique({
          where: { id: payload.customerId },
          select: { id: true, name: true, phone: true },
        }),
        tx.inventoryItem.findMany({
          where: { serialNumber: { in: serials } },
          select: {
            id: true,
            serialNumber: true,
            status: true,
            purchasePrice: true,
          },
        }),
      ]);

      if (!customer) {
        throw new AppError(404, 'Customer not found');
      }

      if (inventoryItems.length !== serials.length) {
        const foundSerials = new Set(inventoryItems.map((i) => i.serialNumber));
        const missing = serials.filter((s) => !foundSerials.has(s));
        throw new AppError(404, `Serial number(s) not found: ${missing.join(', ')}`);
      }

      const unavailable = inventoryItems.filter((i) => i.status !== 'AVAILABLE');
      if (unavailable.length > 0) {
        throw new AppError(
          400,
          `Unit(s) not available for sale: ${unavailable.map((u) => `${u.serialNumber} (${u.status})`).join(', ')}`,
        );
      }

      const itemMap = new Map(inventoryItems.map((i) => [i.serialNumber, i]));
      const itemIds = inventoryItems.map((i) => i.id);

      // Conditional updateMany prevents concurrent race conditions on the same serial
      const updateRes = await tx.inventoryItem.updateMany({
        where: {
          id: { in: itemIds },
          status: 'AVAILABLE',
        },
        data: { status: 'SOLD' },
      });

      if (updateRes.count !== inventoryItems.length) {
        throw new AppError(409, 'One or more selected units were just sold by another transaction');
      }

      const invoiceNumber = await generateInvoiceNumber(tx);

      const createdSale = await tx.sale.create({
        data: {
          invoiceNumber,
          customerId: payload.customerId,
          subTotal,
          discount,
          totalAmount,
          paidAmount,
          dueAmount,
          status,
          saleDate: payload.saleDate ? new Date(payload.saleDate) : new Date(),
          notes: payload.notes,
          createdById: userId,
        },
        select: {
          id: true,
          invoiceNumber: true,
          customerId: true,
          subTotal: true,
          discount: true,
          totalAmount: true,
          paidAmount: true,
          dueAmount: true,
          status: true,
          saleDate: true,
          notes: true,
          createdAt: true,
        },
      });

      const [createdItems, initialPayment] = await Promise.all([
        tx.saleItem.createMany({
          data: normalizedItems.map((item) => {
            const inv = itemMap.get(item.serialNumber)!;
            return {
              saleId: createdSale.id,
              inventoryItemId: inv.id,
              unitCost: roundMoney(inv.purchasePrice),
              salePrice: item.salePrice,
            };
          }),
        }),
        paidAmount > 0
          ? tx.customerPayment.create({
              data: {
                customerId: payload.customerId,
                saleId: createdSale.id,
                amount: paidAmount,
                paymentMethod: payload.paymentMethod || 'CASH',
                notes: 'Initial payment at time of sale',
              },
            })
          : Promise.resolve(null),
      ]);

      return {
        ...createdSale,
        customer,
        itemsCount: createdItems.count,
        payments: initialPayment ? [initialPayment] : [],
      };
    },
    { maxWait: 10000, timeout: 20000 },
  );
};

const getAllSales = async (query: {
  customerId?: string;
  dueOnly?: string;
  startDate?: string;
  endDate?: string;
  page?: string;
  limit?: string;
}) => {
  const { page, limit, skip } = parsePagination(query);
  const where: Prisma.SaleWhereInput = {
    ...(query.customerId && { customerId: query.customerId }),
    ...(query.dueOnly === 'true' && { dueAmount: { gt: 0 } }),
    ...(query.startDate || query.endDate
      ? {
          saleDate: {
            ...(query.startDate && { gte: new Date(query.startDate) }),
            ...(query.endDate && { lte: new Date(query.endDate) }),
          },
        }
      : {}),
  };

  const [data, total] = await Promise.all([
    prisma.sale.findMany({
      where,
      skip,
      take: limit,
      select: {
        id: true,
        invoiceNumber: true,
        customerId: true,
        subTotal: true,
        discount: true,
        totalAmount: true,
        paidAmount: true,
        dueAmount: true,
        status: true,
        saleDate: true,
        createdAt: true,
        customer: { select: { id: true, name: true, phone: true } },
        createdBy: { select: { id: true, name: true } },
        _count: { select: { items: true } },
      },
      orderBy: { saleDate: 'desc' },
    }),
    prisma.sale.count({ where }),
  ]);

  return { data, meta: buildPaginationMeta(page, limit, total) };
};

const getSaleById = async (id: string) => {
  const sale = await prisma.sale.findUnique({
    where: { id },
    include: {
      customer: { select: { id: true, name: true, phone: true, email: true, address: true } },
      createdBy: { select: { id: true, name: true, role: true } },
      items: {
        select: {
          id: true,
          saleId: true,
          inventoryItemId: true,
          salePrice: true,
          unitCost: true,
          inventoryItem: {
            select: {
              id: true,
              serialNumber: true,
              condition: true,
              status: true,
              warrantyDays: true,
              purchasePrice: true,
              product: {
                select: { id: true, name: true, category: true, brand: true, model: true },
              },
            },
          },
        },
      },
      payments: { orderBy: { paymentDate: 'desc' } },
    },
  });

  if (!sale) throw new AppError(404, 'Invoice / Sale not found');
  return sale;
};

export const SaleService = { createSale, getAllSales, getSaleById };
