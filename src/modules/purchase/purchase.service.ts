import prisma from '../../config/prisma.js';
import { AppError } from '../../utils/index.js';
import { Prisma, ProductCondition } from '@prisma/client';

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
  // 1. Check duplicate serial numbers inside the same request
  const serials = payload.items.map((item) => item.serialNumber.trim());
  const uniqueSerials = new Set(serials);
  if (uniqueSerials.size !== serials.length) {
    throw new AppError(400, 'Duplicate serial numbers found in the purchase list');
  }

  // 2. Verify supplier exists
  const supplier = await prisma.supplier.findUnique({
    where: { id: payload.supplierId },
  });
  if (!supplier) {
    throw new AppError(404, 'Supplier not found');
  }

  // 3. Calculate total purchase amount
  const totalAmount = payload.items.reduce((sum, item) => sum + item.purchasePrice, 0);

  // 4. Atomic Transaction: Create Purchase + Add all Serial Units to Inventory
  const result = await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
    const purchase = await tx.purchase.create({
      data: {
        supplierId: payload.supplierId,
        invoiceNumber: payload.invoiceNumber,
        totalAmount,
        purchaseDate: payload.purchaseDate ? new Date(payload.purchaseDate) : new Date(),
        notes: payload.notes,
        createdById: userId,
        items: {
          create: payload.items.map((item) => ({
            productId: item.productId,
            serialNumber: item.serialNumber.trim(),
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

    return purchase;
  });

  return result;
};

const getAllPurchases = async (query: { supplierId?: string; startDate?: string; endDate?: string }) => {
  return prisma.purchase.findMany({
    where: {
      ...(query.supplierId && { supplierId: query.supplierId }),
      ...(query.startDate || query.endDate
        ? {
            purchaseDate: {
              ...(query.startDate && { gte: new Date(query.startDate) }),
              ...(query.endDate && { lte: new Date(query.endDate) }),
            },
          }
        : {}),
    },
    include: {
      supplier: { select: { id: true, name: true, phone: true } },
      createdBy: { select: { id: true, name: true } },
      _count: { select: { items: true } },
    },
    orderBy: { purchaseDate: 'desc' },
  });
};

const getPurchaseById = async (id: string) => {
  const purchase = await prisma.purchase.findUnique({
    where: { id },
    include: {
      supplier: true,
      createdBy: { select: { id: true, name: true, role: true } },
      items: {
        include: {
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
