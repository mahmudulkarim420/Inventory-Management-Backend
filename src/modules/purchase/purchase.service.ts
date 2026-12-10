import { Prisma, ProductCondition, UserRole } from '@prisma/client';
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
  serialNumber: string;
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

const createPurchase = async (userId: string, payload: TCreatePurchaseInput) => {
  const normalizedItems = payload.items.map((item) => ({
    ...item,
    serialNumber: normalizeSerial(item.serialNumber),
    purchasePrice: roundMoney(item.purchasePrice),
  }));

  const serials = normalizedItems.map((item) => item.serialNumber);
  if (new Set(serials).size !== serials.length) {
    throw new AppError(400, 'Duplicate serial numbers found in the purchase list');
  }

  const totalAmount = roundMoney(
    normalizedItems.reduce((sum, item) => sum + item.purchasePrice, 0),
  );

  return prisma.$transaction(async (tx: Prisma.TransactionClient) => {
    const supplier = await tx.supplier.findUnique({
      where: { id: payload.supplierId },
      select: { id: true },
    });
    if (!supplier) {
      throw new AppError(404, 'Supplier not found');
    }

    const uniqueProductIds = [...new Set(normalizedItems.map((i) => i.productId))];
    const existingProducts = await tx.product.findMany({
      where: { id: { in: uniqueProductIds } },
      select: { id: true },
    });
    if (existingProducts.length !== uniqueProductIds.length) {
      throw new AppError(404, 'One or more products in the purchase list were not found');
    }

    const existingSerials = await tx.inventoryItem.findMany({
      where: { serialNumber: { in: serials } },
      select: { serialNumber: true },
    });
    if (existingSerials.length > 0) {
      throw new AppError(
        409,
        `Serial number(s) already exist in inventory: ${existingSerials.map((s) => s.serialNumber).join(', ')}`,
      );
    }

    return tx.purchase.create({
      data: {
        supplierId: payload.supplierId,
        invoiceNumber: payload.invoiceNumber?.trim(),
        totalAmount,
        purchaseDate: payload.purchaseDate ? new Date(payload.purchaseDate) : new Date(),
        notes: payload.notes,
        createdById: userId,
        items: {
          create: normalizedItems.map((item) => ({
            productId: item.productId,
            serialNumber: item.serialNumber,
            condition: item.condition || 'NEW',
            status: 'AVAILABLE',
            purchasePrice: item.purchasePrice,
            warrantyDays: item.warrantyDays,
          })),
        },
      },
      include: {
        supplier: { select: { id: true, name: true, phone: true } },
        items: {
          include: {
            product: { select: { id: true, name: true, category: true } },
          },
        },
      },
    });
  });
};

const getAllPurchases = async (
  query: {
    supplierId?: string;
    startDate?: string;
    endDate?: string;
    page?: string;
    limit?: string;
  },
  userRole?: UserRole,
) => {
  const isStaff = userRole === 'STAFF';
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
        ...(!isStaff && { totalAmount: true }),
        purchaseDate: true,
        notes: true,
        createdById: true,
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

const getPurchaseById = async (id: string, userRole?: UserRole) => {
  const isStaff = userRole === 'STAFF';

  const purchase = await prisma.purchase.findUnique({
    where: { id },
    select: {
      id: true,
      invoiceNumber: true,
      supplierId: true,
      ...(!isStaff && { totalAmount: true }),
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
          serialNumber: true,
          condition: true,
          status: true,
          ...(!isStaff && { purchasePrice: true }),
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
