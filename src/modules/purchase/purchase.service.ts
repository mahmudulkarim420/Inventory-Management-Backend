import crypto from 'node:crypto';
import { PaymentMethod, Prisma } from '@prisma/client';
import prisma from '../../config/prisma.js';
import {
  AppError,
  buildPaginationMeta,
  computeSaleStatus,
  normalizePhone,
  parseDateRange,
  parsePagination,
  roundMoney,
  validateUnitQuantity,
} from '../../utils/index.js';

type TPurchaseItemInput = {
  productId: string;
  quantity: number;
  purchasePrice: number;
};

type TCreatePurchaseInput = {
  supplierId?: string;
  supplierName?: string;
  supplierPhone?: string;
  supplierAddress?: string;
  invoiceNumber?: string;
  paidAmount?: number;
  paymentMethod?: PaymentMethod;
  purchaseDate?: string;
  notes?: string;
  items: TPurchaseItemInput[];
};

const resolveSupplier = async (
  tx: Prisma.TransactionClient,
  payload: TCreatePurchaseInput,
): Promise<{ id: string; name: string; phone: string }> => {
  if (payload.supplierId) {
    const existing = await tx.supplier.findUnique({
      where: { id: payload.supplierId },
      select: { id: true, name: true, phone: true },
    });
    if (!existing) {
      throw new AppError(404, 'Supplier not found');
    }
    return existing;
  }

  const trimmedName = payload.supplierName?.trim();
  const normalizedPhone = payload.supplierPhone?.trim()
    ? normalizePhone(payload.supplierPhone)
    : undefined;
  const trimmedAddress = payload.supplierAddress?.trim() || undefined;

  if (!trimmedName && !normalizedPhone) {
    throw new AppError(400, 'Provide supplierId or supplierName / supplierPhone');
  }

  // 1. Try match by normalized phone
  if (normalizedPhone) {
    const byPhone = await tx.supplier.findUnique({
      where: { phone: normalizedPhone },
      select: { id: true, name: true, phone: true },
    });
    if (byPhone) return byPhone;
  }

  // 2. Try match by case-insensitive exact name
  if (trimmedName) {
    const byName = await tx.supplier.findFirst({
      where: { name: { equals: trimmedName, mode: 'insensitive' } },
      select: { id: true, name: true, phone: true },
    });
    if (byName) return byName;
  }

  // 3. Auto-create new Supplier record inside the transaction
  const autoPhone =
    normalizedPhone ?? `SUP-${Date.now()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;

  return tx.supplier.create({
    data: {
      name: trimmedName || normalizedPhone!,
      phone: autoPhone,
      address: trimmedAddress,
    },
    select: { id: true, name: true, phone: true },
  });
};

const createPurchase = async (userId: string, payload: TCreatePurchaseInput) => {
  return prisma.$transaction(
    async (tx: Prisma.TransactionClient) => {
      const uniqueProductIds = [...new Set(payload.items.map((i) => i.productId))];

      const [supplier, existingProducts] = await Promise.all([
        resolveSupplier(tx, payload),
        tx.product.findMany({
          where: { id: { in: uniqueProductIds } },
          select: { id: true, name: true, unit: true },
        }),
      ]);

      if (existingProducts.length !== uniqueProductIds.length) {
        throw new AppError(404, 'One or more products in the purchase list were not found');
      }

      const productMap = new Map(existingProducts.map((p) => [p.id, p]));

      const normalizedItems = payload.items.map((item) => {
        const product = productMap.get(item.productId)!;
        const quantity = validateUnitQuantity(
          item.quantity,
          product.unit,
          `Quantity for "${product.name}"`,
        );
        const purchasePrice = roundMoney(item.purchasePrice);
        if (purchasePrice <= 0) {
          throw new AppError(400, 'Purchase price must be greater than 0');
        }

        return {
          productId: item.productId,
          unit: product.unit,
          quantity,
          purchasePrice,
          lineTotal: roundMoney(purchasePrice * quantity),
        };
      });

      const totalAmount = roundMoney(
        normalizedItems.reduce((sum, item) => sum + item.lineTotal, 0),
      );
      const paidAmount = roundMoney(payload.paidAmount ?? 0);
      if (paidAmount < 0 || paidAmount > totalAmount) {
        throw new AppError(400, 'Paid amount cannot be negative or exceed total purchase amount');
      }
      const dueAmount = roundMoney(totalAmount - paidAmount);
      const status = computeSaleStatus(totalAmount, paidAmount);

      const purchase = await tx.purchase.create({
        data: {
          supplierId: supplier.id,
          invoiceNumber: payload.invoiceNumber?.trim(),
          totalAmount,
          paidAmount,
          dueAmount,
          status,
          purchaseDate: payload.purchaseDate ? new Date(payload.purchaseDate) : new Date(),
          notes: payload.notes,
          createdById: userId,
        },
        select: {
          id: true,
          invoiceNumber: true,
          supplierId: true,
          totalAmount: true,
          paidAmount: true,
          dueAmount: true,
          status: true,
          purchaseDate: true,
          notes: true,
          createdById: true,
          createdAt: true,
        },
      });

      const [createdItems, initialPayment] = await Promise.all([
        tx.inventoryItem.createMany({
          data: normalizedItems.map((item) => ({
            purchaseId: purchase.id,
            productId: item.productId,
            unit: item.unit,
            quantity: item.quantity,
            status: 'AVAILABLE',
            purchasePrice: item.purchasePrice,
          })),
        }),
        paidAmount > 0
          ? tx.supplierPayment.create({
              data: {
                supplierId: supplier.id,
                purchaseId: purchase.id,
                amount: paidAmount,
                paymentMethod: payload.paymentMethod || 'CASH',
                notes: 'Initial payment at time of purchase',
              },
            })
          : Promise.resolve(null),
      ]);

      return {
        ...purchase,
        supplier,
        itemsCount: createdItems.count,
        payments: initialPayment ? [initialPayment] : [],
      };
    },
    { maxWait: 10000, timeout: 20000 },
  );
};

const getAllPurchases = async (query: {
  supplierId?: string;
  dueOnly?: string;
  search?: string;
  startDate?: string;
  endDate?: string;
  page?: string;
  limit?: string;
}) => {
  const { page, limit, skip } = parsePagination(query);
  const search = query.search?.trim();

  const dateRange = parseDateRange(query.startDate, query.endDate);

  const where: Prisma.PurchaseWhereInput = {
    ...(query.supplierId && { supplierId: query.supplierId }),
    ...(query.dueOnly === 'true' && { dueAmount: { gt: 0 } }),
    ...(search && {
      OR: [
        { invoiceNumber: { contains: search, mode: 'insensitive' } },
        { notes: { contains: search, mode: 'insensitive' } },
        { supplier: { name: { contains: search, mode: 'insensitive' } } },
        { supplier: { phone: { contains: search, mode: 'insensitive' } } },
      ],
    }),
    ...(dateRange && { purchaseDate: dateRange }),
  };

  const [data, total] = await Promise.all([
    prisma.purchase.findMany({
      where,
      skip,
      take: limit,
      select: {
        id: true,
        invoiceNumber: true,
        supplierId: true,
        totalAmount: true,
        paidAmount: true,
        dueAmount: true,
        status: true,
        purchaseDate: true,
        createdAt: true,
        supplier: { select: { id: true, name: true, phone: true } },
        createdBy: { select: { id: true, name: true } },
        items: {
          select: {
            quantity: true,
            unit: true,
            product: { select: { id: true, name: true, unit: true } },
          },
        },
        _count: { select: { items: true } },
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    }),
    prisma.purchase.count({ where }),
  ]);

  return { data, meta: buildPaginationMeta(page, limit, total) };
};

const getPurchaseById = async (id: string) => {
  const purchase = await prisma.purchase.findUnique({
    where: { id },
    select: {
      id: true,
      invoiceNumber: true,
      supplierId: true,
      totalAmount: true,
      paidAmount: true,
      dueAmount: true,
      status: true,
      purchaseDate: true,
      notes: true,
      createdById: true,
      createdAt: true,
      supplier: true,
      createdBy: { select: { id: true, name: true, role: true } },
      items: {
        select: {
          id: true,
          productId: true,
          quantity: true,
          unit: true,
          status: true,
          purchasePrice: true,
          createdAt: true,
          product: { select: { id: true, name: true, category: true, brand: true, unit: true } },
        },
      },
      payments: { orderBy: { paymentDate: 'desc' } },
    },
  });

  if (!purchase) {
    throw new AppError(404, 'Purchase record not found');
  }
  return purchase;
};

export const PurchaseService = {
  createPurchase,
  getAllPurchases,
  getPurchaseById,
};
