import { ItemStatus, ProductCondition } from '@prisma/client';
import prisma from '../../config/prisma.js';
import { AppError } from '../../utils/index.js';

const getInventoryItems = async (query: {
  productId?: string;
  condition?: ProductCondition;
  status?: ItemStatus;
  search?: string;
}) => {
  return prisma.inventoryItem.findMany({
    where: {
      ...(query.productId && { productId: query.productId }),
      ...(query.condition && { condition: query.condition }),
      ...(query.status && { status: query.status }),
      ...(query.search && {
        OR: [
          { serialNumber: { contains: query.search, mode: 'insensitive' } },
          { product: { name: { contains: query.search, mode: 'insensitive' } } },
        ],
      }),
    },
    include: {
      product: { select: { id: true, name: true, category: true, brand: true } },
      purchase: {
        select: {
          id: true,
          purchaseDate: true,
          supplier: { select: { id: true, name: true } },
        },
      },
    },
    orderBy: { createdAt: 'desc' },
  });
};

const getBySerialNumber = async (serialNumber: string) => {
  const item = await prisma.inventoryItem.findUnique({
    where: { serialNumber },
    include: {
      product: true,
      purchase: { include: { supplier: { select: { id: true, name: true } } } },
      saleItem: {
        include: {
          sale: {
            select: {
              id: true,
              invoiceNumber: true,
              saleDate: true,
              customer: { select: { id: true, name: true, phone: true } },
            },
          },
        },
      },
    },
  });

  if (!item) {
    throw new AppError(404, 'No unit found with this serial number');
  }
  return item;
};

const updateItemStatus = async (id: string, status: 'AVAILABLE' | 'DAMAGED') => {
  const existing = await prisma.inventoryItem.findUnique({ where: { id } });
  if (!existing) throw new AppError(404, 'Inventory item not found');
  if (existing.status === 'SOLD') {
    throw new AppError(400, 'Cannot change status of an already SOLD unit');
  }

  return prisma.inventoryItem.update({
    where: { id },
    data: { status },
  });
};

export const InventoryService = {
  getInventoryItems,
  getBySerialNumber,
  updateItemStatus,
};
