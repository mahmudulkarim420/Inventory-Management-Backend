import { PaymentMethod, Prisma } from '@prisma/client';
import prisma from '../../config/prisma.js';
import { AppError } from '../../utils/index.js';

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

const generateInvoiceNumber = async (): Promise<string> => {
  const now = new Date();
  const dateStr = now.toISOString().slice(0, 10).replace(/-/g, ''); // e.g., 20261121
  const prefix = `INV-${dateStr}-`;

  const lastSale = await prisma.sale.findFirst({
    where: { invoiceNumber: { startsWith: prefix } },
    orderBy: { invoiceNumber: 'desc' },
    select: { invoiceNumber: true },
  });

  const nextSeq = lastSale
    ? parseInt(lastSale.invoiceNumber.split('-')[2], 10) + 1
    : 1;

  return `${prefix}${String(nextSeq).padStart(4, '0')}`;
};

const createSale = async (userId: string, payload: TCreateSaleInput) => {
  // 1. Check duplicate serials in request
  const serials = payload.items.map((i) => i.serialNumber.trim());
  if (new Set(serials).size !== serials.length) {
    throw new AppError(400, 'Duplicate serial numbers found in the sale request');
  }

  // 2. Verify customer exists
  const customer = await prisma.customer.findUnique({ where: { id: payload.customerId } });
  if (!customer) {
    throw new AppError(404, 'Customer not found');
  }

  // 3. Calculate totals & validate amounts
  const subTotal = payload.items.reduce((sum, item) => sum + item.salePrice, 0);
  const discount = payload.discount || 0;
  if (discount > subTotal) {
    throw new AppError(400, 'Discount cannot exceed subtotal');
  }

  const totalAmount = subTotal - discount;
  const paidAmount = payload.paidAmount || 0;
  if (paidAmount > totalAmount) {
    throw new AppError(400, 'Paid amount cannot exceed total invoice amount');
  }
  const dueAmount = totalAmount - paidAmount;

  const invoiceNumber = await generateInvoiceNumber();

  // 4. Atomic Transaction: Verify stock -> Mark SOLD -> Create Sale + Items + Initial Payment
  const sale = await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
    const inventoryItems = await tx.inventoryItem.findMany({
      where: { serialNumber: { in: serials } },
    });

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

    // Map serialNumber -> InventoryItem for quick lookup
    const itemMap = new Map(inventoryItems.map((i) => [i.serialNumber, i]));

    // Mark all units as SOLD
    await tx.inventoryItem.updateMany({
      where: { id: { in: inventoryItems.map((i) => i.id) } },
      data: { status: 'SOLD' },
    });

    // Create Sale with SaleItems (snapshotting purchasePrice as unitCost)
    const createdSale = await tx.sale.create({
      data: {
        invoiceNumber,
        customerId: payload.customerId,
        subTotal,
        discount,
        totalAmount,
        paidAmount,
        dueAmount,
        saleDate: payload.saleDate ? new Date(payload.saleDate) : new Date(),
        notes: payload.notes,
        createdById: userId,
        items: {
          create: payload.items.map((item) => {
            const inv = itemMap.get(item.serialNumber.trim())!;
            return {
              inventoryItemId: inv.id,
              unitCost: inv.purchasePrice, // Exact cost snapshot for profit calculation
              salePrice: item.salePrice,
            };
          }),
        },
        ...(paidAmount > 0 && {
          payments: {
            create: {
              customerId: payload.customerId,
              amount: paidAmount,
              paymentMethod: payload.paymentMethod || 'CASH',
              notes: 'Initial payment at time of sale',
            },
          },
        }),
      },
      include: {
        customer: { select: { id: true, name: true, phone: true } },
        items: {
          include: {
            inventoryItem: {
              select: {
                id: true,
                serialNumber: true,
                condition: true,
                warrantyDays: true,
                product: { select: { id: true, name: true, category: true, brand: true } },
              },
            },
          },
        },
        payments: true,
      },
    });

    return createdSale;
  });

  return sale;
};

const getAllSales = async (query: {
  customerId?: string;
  dueOnly?: string;
  startDate?: string;
  endDate?: string;
}) => {
  return prisma.sale.findMany({
    where: {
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
    },
    include: {
      customer: { select: { id: true, name: true, phone: true } },
      createdBy: { select: { id: true, name: true } },
      _count: { select: { items: true } },
    },
    orderBy: { saleDate: 'desc' },
  });
};

const getSaleById = async (id: string) => {
  const sale = await prisma.sale.findUnique({
    where: { id },
    include: {
      customer: true,
      createdBy: { select: { id: true, name: true, role: true } },
      items: {
        include: {
          inventoryItem: {
            include: { product: true },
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
