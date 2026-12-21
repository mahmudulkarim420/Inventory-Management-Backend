import { Prisma, UnitType } from '@prisma/client';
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

const fetchProductStockStats = async (
  productIds: string[],
): Promise<
  Map<string, { availableQuantity: number; totalStockValue: number; averageCost: number }>
> => {
  const statsMap = new Map<
    string,
    { availableQuantity: number; totalStockValue: number; averageCost: number }
  >();

  if (productIds.length === 0) return statsMap;

  const rows = await prisma.$queryRaw<TProductStockStatsRow[]>`
    SELECT
      "productId",
      COALESCE(SUM(quantity), 0)::numeric(14,3) AS "availableQuantity",
      COALESCE(SUM("purchasePrice" * quantity), 0)::numeric(14,2) AS "totalStockValue"
    FROM "InventoryItem"
    WHERE status = 'AVAILABLE'
      AND "productId" IN (${Prisma.join(productIds)})
    GROUP BY "productId"
  `;

  for (const row of rows) {
    const availableQuantity = roundQty(row.availableQuantity);
    const totalStockValue = roundMoney(row.totalStockValue);
    const averageCost =
      availableQuantity > 0 ? roundMoney(totalStockValue / availableQuantity) : 0;

    statsMap.set(row.productId, {
      availableQuantity,
      totalStockValue,
      averageCost,
    });
  }

  return statsMap;
};

const createProduct = async (payload: {
  name: string;
  category: string;
  brand?: string;
  model?: string;
  unit?: UnitType;
  description?: string;
}) => {
  const name = payload.name.trim();
  const category = payload.category.trim();
  const brand = payload.brand?.trim() || null;
  const model = payload.model?.trim() || null;
  const unit: UnitType = payload.unit ?? 'PCS';

  const existing = await prisma.product.findFirst({
    where: {
      name: { equals: name, mode: 'insensitive' },
      brand: brand ? { equals: brand, mode: 'insensitive' } : null,
      model: model ? { equals: model, mode: 'insensitive' } : null,
    },
    select: { id: true },
  });

  if (existing) {
    throw new AppError(409, 'Product with the same name, brand, and model already exists');
  }

  return prisma.product.create({
    data: {
      name,
      category,
      brand,
      model,
      unit,
      description: payload.description?.trim(),
    },
  });
};

const getAllProducts = async (query: {
  search?: string;
  category?: string;
  sort?: string;
  page?: string;
  limit?: string;
}) => {
  const { page, limit, skip } = parsePagination(query, 500);
  const search = query.search?.trim();

  const where: Prisma.ProductWhereInput = {
    ...(query.category && { category: { equals: query.category.trim(), mode: 'insensitive' } }),
    ...(search && {
      OR: [
        { name: { contains: search, mode: 'insensitive' } },
        { brand: { contains: search, mode: 'insensitive' } },
        { model: { contains: search, mode: 'insensitive' } },
      ],
    }),
  };

  let orderBy: Prisma.ProductOrderByWithRelationInput[];
  if (query.sort === 'name') {
    orderBy = [{ name: 'asc' }, { id: 'asc' }];
  } else if (query.sort === 'oldest') {
    orderBy = [{ createdAt: 'asc' }, { id: 'asc' }];
  } else {
    orderBy = [{ createdAt: 'desc' }, { id: 'desc' }];
  }

  const [products, total] = await Promise.all([
    prisma.product.findMany({
      where,
      skip,
      take: limit,
      select: {
        id: true,
        name: true,
        category: true,
        brand: true,
        model: true,
        unit: true,
        createdAt: true,
      },
      orderBy,
    }),
    prisma.product.count({ where }),
  ]);

  const statsMap = await fetchProductStockStats(products.map((p) => p.id));

  const data = products.map((product) => {
    const stats = statsMap.get(product.id) ?? {
      availableQuantity: 0,
      totalStockValue: 0,
      averageCost: 0,
    };

    return {
      ...product,
      availableQuantity: stats.availableQuantity,
      totalStockValue: stats.totalStockValue,
      averageCost: stats.averageCost,
      stock: {
        totalAvailable: stats.availableQuantity,
      },
    };
  });

  return { data, meta: buildPaginationMeta(page, limit, total) };
};

const getProductById = async (id: string) => {
  const [product, statsMap] = await Promise.all([
    prisma.product.findUnique({
      where: { id },
      include: {
        inventoryItems: {
          where: { status: 'AVAILABLE' },
          select: {
            id: true,
            quantity: true,
            unit: true,
            status: true,
            purchasePrice: true,
            createdAt: true,
          },
          orderBy: { createdAt: 'desc' },
        },
      },
    }),
    fetchProductStockStats([id]),
  ]);

  if (!product) throw new AppError(404, 'Product not found');

  const stats = statsMap.get(id) ?? {
    availableQuantity: 0,
    totalStockValue: 0,
    averageCost: 0,
  };

  return {
    ...product,
    availableQuantity: stats.availableQuantity,
    totalStockValue: stats.totalStockValue,
    averageCost: stats.averageCost,
  };
};

const updateProduct = async (
  id: string,
  payload: {
    name?: string;
    category?: string;
    brand?: string;
    model?: string;
    unit?: UnitType;
    description?: string;
  },
) => {
  const current = await prisma.product.findUnique({ where: { id } });
  if (!current) throw new AppError(404, 'Product not found');

  const name = payload.name !== undefined ? payload.name.trim() : current.name;
  const brand = payload.brand !== undefined ? payload.brand.trim() || null : current.brand;
  const model = payload.model !== undefined ? payload.model.trim() || null : current.model;

  const duplicate = await prisma.product.findFirst({
    where: {
      id: { not: id },
      name: { equals: name, mode: 'insensitive' },
      brand: brand ? { equals: brand, mode: 'insensitive' } : null,
      model: model ? { equals: model, mode: 'insensitive' } : null,
    },
    select: { id: true },
  });

  if (duplicate) {
    throw new AppError(409, 'Product with the same name, brand, and model already exists');
  }

  return prisma.product.update({
    where: { id },
    data: {
      ...(payload.name !== undefined && { name }),
      ...(payload.category !== undefined && { category: payload.category.trim() }),
      ...(payload.brand !== undefined && { brand }),
      ...(payload.model !== undefined && { model }),
      ...(payload.unit !== undefined && { unit: payload.unit }),
      ...(payload.description !== undefined && { description: payload.description.trim() }),
    },
  });
};

const deleteProduct = async (id: string) => {
  const existing = await prisma.product.findUnique({ where: { id }, select: { id: true } });
  if (!existing) throw new AppError(404, 'Product not found');

  const linkedInventoryCount = await prisma.inventoryItem.count({ where: { productId: id } });
  if (linkedInventoryCount > 0) {
    throw new AppError(
      400,
      `Cannot delete product: ${linkedInventoryCount} inventory item(s) are linked to this product`,
    );
  }

  return prisma.product.delete({ where: { id } });
};

export const ProductService = {
  createProduct,
  getAllProducts,
  getProductById,
  updateProduct,
  deleteProduct,
};
