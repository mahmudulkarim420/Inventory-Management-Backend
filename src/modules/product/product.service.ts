import prisma from '../../config/prisma.js';
import { AppError } from '../../utils/index.js';
import { Prisma } from '@prisma/client';

const createProduct = async (payload: {
  name: string;
  category: string;
  brand?: string;
  model?: string;
  description?: string;
}) => {
  return prisma.product.create({ data: payload });
};

const getAllProducts = async (query: { search?: string; category?: string }) => {
  const products = await prisma.product.findMany({
    where: {
      ...(query.category && { category: { equals: query.category, mode: 'insensitive' } }),
      ...(query.search && {
        OR: [
          { name: { contains: query.search, mode: 'insensitive' } },
          { brand: { contains: query.search, mode: 'insensitive' } },
          { model: { contains: query.search, mode: 'insensitive' } },
        ],
      }),
    },
    include: {
      inventoryItems: {
        where: { status: 'AVAILABLE' },
        select: { condition: true },
      },
    },
    orderBy: { createdAt: 'desc' },
  });

  return products.map(({ inventoryItems, ...product }) => {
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
};

const getProductById = async (id: string) => {
  const product = await prisma.product.findUnique({
    where: { id },
    include: {
      inventoryItems: {
        where: { status: 'AVAILABLE' },
        orderBy: { createdAt: 'desc' },
      },
    },
  });
  if (!product) throw new AppError(404, 'Product not found');
  return product;
};

const updateProduct = async (id: string, payload: Prisma.ProductUpdateInput) => {
  return prisma.product.update({ where: { id }, data: payload });
};

const deleteProduct = async (id: string) => {
  return prisma.product.delete({ where: { id } });
};

export const ProductService = {
  createProduct,
  getAllProducts,
  getProductById,
  updateProduct,
  deleteProduct,
};
