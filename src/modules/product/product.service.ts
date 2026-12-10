import { Prisma } from '@prisma/client';
import prisma from '../../config/prisma.js';
import { AppError, buildPaginationMeta, parsePagination } from '../../utils/index.js';

const createProduct = async (payload: {
  name: string;
  category: string;
  brand?: string;
  model?: string;
  description?: string;
}) => {
  const name = payload.name.trim();
  const category = payload.category.trim();
  const brand = payload.brand?.trim() || null;
  const model = payload.model?.trim() || null;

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
      description: payload.description?.trim(),
    },
  });
};

const getAllProducts = async (query: {
  search?: string;
  category?: string;
  page?: string;
  limit?: string;
}) => {
  const { page, limit, skip } = parsePagination(query);
  const where: Prisma.ProductWhereInput = {
    ...(query.category && { category: { equals: query.category.trim(), mode: 'insensitive' } }),
    ...(query.search && {
      OR: [
        { name: { contains: query.search.trim(), mode: 'insensitive' } },
        { brand: { contains: query.search.trim(), mode: 'insensitive' } },
        { model: { contains: query.search.trim(), mode: 'insensitive' } },
      ],
    }),
  };

  const [products, total] = await Promise.all([
    prisma.product.findMany({
      where,
      skip,
      take: limit,
      include: {
        inventoryItems: {
          where: { status: 'AVAILABLE' },
          select: { condition: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    }),
    prisma.product.count({ where }),
  ]);

  const data = products.map(({ inventoryItems, ...product }) => {
    const newStock = inventoryItems.filter((i) => i.condition === 'NEW').length;
    const usedStock = inventoryItems.filter((i) => i.condition === 'USED').length;
    return {
      ...product,
      stock: {
        totalAvailable: newStock + usedStock,
        new: newStock,
        used: usedStock,
      },
    };
  });

  return { data, meta: buildPaginationMeta(page, limit, total) };
};

const getProductById = async (id: string) => {
  const product = await prisma.product.findUnique({
    where: { id },
    include: {
      inventoryItems: {
        where: { status: 'AVAILABLE' },
        select: {
          id: true,
          serialNumber: true,
          condition: true,
          status: true,
          warrantyDays: true,
          createdAt: true,
        },
        orderBy: { createdAt: 'desc' },
      },
    },
  });
  if (!product) throw new AppError(404, 'Product not found');
  return product;
};

const updateProduct = async (
  id: string,
  payload: {
    name?: string;
    category?: string;
    brand?: string;
    model?: string;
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
