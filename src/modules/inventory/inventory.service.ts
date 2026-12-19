import { ItemStatus, Prisma } from '@prisma/client';
import prisma from '../../config/prisma.js';
import {
  AppError,
  buildPaginationMeta,
  parsePagination,
  roundMoney,
  roundQty,
} from '../../utils/index.js';

type TProductStockStatsRow = {
  productId: string;
  availableQuantity: Prisma.Decimal;
  totalStockValue: Prisma.Decimal;
};

const getInventoryItems = async (query: {
  productId?: string;
  status?: ItemStatus;
  search?: string;
  page?: string;
  limit?: string;
}) => {
  const { page, limit, skip } = parsePagination(query);
  const search = query.search?.trim();

  const where: Prisma.InventoryItemWhereInput = {
    ...(query.productId && { productId: query.productId }),
    ...(query.status && { status: query.status }),
    ...(search && {
      OR: [
        { product: { name: { contains: search, mode: 'insensitive' } } },
        { product: { brand: { contains: search, mode: 'insensitive' } } },
        { product: { model: { contains: search, mode: 'insensitive' } } },
      ],
    }),
  };

  const [items, total] = await Promise.all([
    prisma.inventoryItem.findMany({
      where,
      skip,
      take: limit,
      select: {
        id: true,
        productId: true,
        quantity: true,
        unit: true,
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
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    }),
    prisma.inventoryItem.count({ where }),
  ]);

  const productIds = [...new Set(items.map((i) => i.productId))];
  const statsRows = productIds.length
    ? await prisma.$queryRaw<TProductStockStatsRow[]>`
        SELECT
          "productId",
          COALESCE(SUM(quantity), 0)::numeric(14,3) AS "availableQuantity",
          COALESCE(SUM("purchasePrice" * quantity), 0)::numeric(14,2) AS "totalStockValue"
        FROM "InventoryItem"
        WHERE status = 'AVAILABLE'
          AND "productId" IN (${Prisma.join(productIds)})
        GROUP BY "productId"
      `
    : [];

  const statsMap = new Map(
    statsRows.map((row) => {
      const availableQuantity = roundQty(row.availableQuantity);
      const totalStockValue = roundMoney(row.totalStockValue);
      const averageCost =
        availableQuantity > 0 ? roundMoney(totalStockValue / availableQuantity) : 0;
      return [row.productId, { availableQuantity, totalStockValue, averageCost }];
    }),
  );

  const data = items.map((item) => {
    const stats = statsMap.get(item.productId) ?? {
      availableQuantity: 0,
      totalStockValue: 0,
      averageCost: 0,
    };

    return {
      ...item,
      availableQuantity: stats.availableQuantity,
      totalStockValue: stats.totalStockValue,
      averageCost: stats.averageCost,
    };
  });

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
