import crypto from 'node:crypto';
import { Prisma, ProductCondition } from '@prisma/client';
import prisma from '../../config/prisma.js';
import {
  AppError,
  buildPaginationMeta,
  normalizeSerial,
  parsePagination,
  roundMoney,
} from '../../utils/index.js';

type TPurchaseItemInput = {
  productId: string;
  isSerialized?: boolean;
  serialNumber?: string;
  quantity?: number;
  condition?: ProductCondition;
  purchasePrice: number;
  warrantyDays?: number;
};

type TCreatePurchaseInput = {
  supplierId: string;
  invoiceNumber?: string;
  purchaseDate?: string;
  notes?: string;
  items: TPurchaseItemInput[];
};

const generateBatchCode = (usedCodes: Set<string>): string => {
  const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  let code = '';
  do {
    const suffix = crypto.randomBytes(2).toString('hex').toUpperCase();
    code = `BATCH-${dateStr}-${suffix}`;
  } while (usedCodes.has(code));
  return code;
};

const createPurchase = async (userId: string, payload: TCreatePurchaseInput) => {
  const usedSerials = new Set<string>();
  const normalizedItems = payload.items.map((item) => {
    const isSerialized = item.isSerialized ?? true;
    const purchasePrice = roundMoney(item.purchasePrice);

    let serialNumber: string;
    let quantity: number;

    if (isSerialized) {
      if (!item.serialNumber || item.serialNumber.trim().length < 2) {
        throw new AppError(400, 'Serial number is required for serialized inventory items');
      }
      serialNumber = normalizeSerial(item.serialNumber);
      quantity = 1;
    } else {
      quantity = item.quantity ?? 1;
      if (!Number.isInteger(quantity) || quantity < 1) {
        throw new AppError(400, 'Quantity must be an integer >= 1 for batch inventory items');
      }
      serialNumber =
        item.serialNumber && item.serialNumber.trim().length > 0
          ? normalizeSerial(item.serialNumber)
          : generateBatchCode(usedSerials);
    }

    if (usedSerials.has(serialNumber)) {
      throw new AppError(400, `Duplicate serial/batch code in purchase list: ${serialNumber}`);
    }
    usedSerials.add(serialNumber);

    return {
      productId: item.productId,
      isSerialized,
      serialNumber,
      quantity,
      condition: item.condition || 'NEW',
      purchasePrice,
      lineTotal: roundMoney(purchasePrice * quantity),
      warrantyDays: item.warrantyDays,
    };
  });

  const serials = normalizedItems.map((item) => item.serialNumber);
  const totalAmount = roundMoney(normalizedItems.reduce((sum, item) => sum + item.lineTotal, 0));

  return prisma.$transaction(
    async (tx: Prisma.TransactionClient) => {
      const uniqueProductIds = [...new Set(normalizedItems.map((i) => i.productId))];

      const [supplier, existingProducts, existingSerials] = await Promise.all([
        tx.supplier.findUnique({
          where: { id: payload.supplierId },
          select: { id: true, name: true, phone: true },
        }),
        tx.product.findMany({
          where: { id: { in: uniqueProductIds } },
          select: { id: true },
        }),
        tx.inventoryItem.findMany({
          where: { serialNumber: { in: serials } },
          select: { serialNumber: true },
        }),
      ]);

      if (!supplier) {
        throw new AppError(404, 'Supplier not found');
      }
      if (existingProducts.length !== uniqueProductIds.length) {
        throw new AppError(404, 'One or more products in the purchase list were not found');
      }
      if (existingSerials.length > 0) {
        throw new AppError(
          409,
          `Serial/batch code(s) already exist in inventory: ${existingSerials.map((s) => s.serialNumber).join(', ')}`,
        );
      }

      const purchase = await tx.purchase.create({
        data: {
          supplierId: payload.supplierId,
          invoiceNumber: payload.invoiceNumber?.trim(),
          totalAmount,
          purchaseDate: payload.purchaseDate ? new Date(payload.purchaseDate) : new Date(),
          notes: payload.notes,
          createdById: userId,
        },
        select: {
          id: true,
          invoiceNumber: true,
          supplierId: true,
          totalAmount: true,
          purchaseDate: true,
          notes: true,
          createdById: true,
          createdAt: true,
        },
      });

      const createdItems = await tx.inventoryItem.createMany({
        data: normalizedItems.map((item) => ({
          purchaseId: purchase.id,
          productId: item.productId,
          isSerialized: item.isSerialized,
          serialNumber: item.serialNumber,
          quantity: item.quantity,
          condition: item.condition,
          status: 'AVAILABLE',
          purchasePrice: item.purchasePrice,
          warrantyDays: item.warrantyDays,
        })),
      });

      return {
        ...purchase,
        supplier,
        itemsCount: createdItems.count,
      };
    },
    { maxWait: 10000, timeout: 20000 },
  );
};

const getAllPurchases = async (query: {
  supplierId?: string;
  startDate?: string;
  endDate?: string;
  page?: string;
  limit?: string;
}) => {
  const { page, limit, skip } = parsePagination(query);

  const where: Prisma.PurchaseWhereInput = {
    ...(query.supplierId && { supplierId: query.supplierId }),
    ...(query.startDate || query.endDate
      ? {
          purchaseDate: {
            ...(query.startDate && { gte: new Date(query.startDate) }),
            ...(query.endDate && { lte: new Date(query.endDate) }),
          },
        }
      : {}),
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
        purchaseDate: true,
        createdAt: true,
        supplier: { select: { id: true, name: true, phone: true } },
        createdBy: { select: { id: true, name: true } },
        _count: { select: { items: true } },
      },
      orderBy: { purchaseDate: 'desc' },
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
          isSerialized: true,
          serialNumber: true,
          quantity: true,
          condition: true,
          status: true,
          purchasePrice: true,
          warrantyDays: true,
          createdAt: true,
          product: { select: { id: true, name: true, category: true, brand: true } },
        },
      },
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
