import { ItemStatus, Prisma, ProductCondition } from '@prisma/client';
import prisma from '../../config/prisma.js';
import { AppError, buildPaginationMeta, parsePagination } from '../../utils/index.js';

const getInventoryItems = async (query: {
  productId?: string;
  condition?: ProductCondition;
  status?: ItemStatus;
  search?: string;
  page?: string;
  limit?: string;
}) => {
  const { page, limit, skip } = parsePagination(query);
  const search = query.search?.trim();

  const where: Prisma.InventoryItemWhereInput = {
    ...(query.productId && { productId: query.productId }),
    ...(query.condition && { condition: query.condition }),
    ...(query.status && { status: query.status }),
    ...(search && {
      OR: [
        { product: { name: { contains: search, mode: 'insensitive' } } },
        { product: { brand: { contains: search, mode: 'insensitive' } } },
        { product: { model: { contains: search, mode: 'insensitive' } } },
      ],
    }),
  };

  const [data, total] = await Promise.all([
    prisma.inventoryItem.findMany({
      where,
      skip,
      take: limit,
      select: {
        id: true,
        productId: true,
        quantity: true,
        unit: true,
        condition: true,
        status: true,
        purchasePrice: true,
        createdAt: true,
        product: {
          select: { id: true, name: true, category: true, brand: true, model: true, unit: true },
        },
        purchase: {
          select: {
            id: true,
            invoiceNumber: true,
            purchaseDate: true,
            supplier: { select: { id: true, name: true } },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    }),
    prisma.inventoryItem.count({ where }),
  ]);

  return { data, meta: buildPaginationMeta(page, limit, total) };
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
  updateItemStatus,
};
