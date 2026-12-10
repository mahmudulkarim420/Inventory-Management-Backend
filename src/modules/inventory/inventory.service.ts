import { ItemStatus, Prisma, ProductCondition, UserRole } from '@prisma/client';
import prisma from '../../config/prisma.js';
import {
  AppError,
  buildPaginationMeta,
  normalizeSerial,
  parsePagination,
} from '../../utils/index.js';

const getInventoryItems = async (
  query: {
    productId?: string;
    condition?: ProductCondition;
    status?: ItemStatus;
    search?: string;
    page?: string;
    limit?: string;
  },
  userRole?: UserRole,
) => {
  const isStaff = userRole === 'STAFF';
  const { page, limit, skip } = parsePagination(query);

  const where: Prisma.InventoryItemWhereInput = {
    ...(query.productId && { productId: query.productId }),
    ...(query.condition && { condition: query.condition }),
    ...(query.status && { status: query.status }),
    ...(query.search && {
      OR: [
        { serialNumber: { contains: query.search.trim(), mode: 'insensitive' } },
        { product: { name: { contains: query.search.trim(), mode: 'insensitive' } } },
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
        purchaseId: true,
        serialNumber: true,
        condition: true,
        status: true,
        ...(!isStaff && { purchasePrice: true }),
        warrantyDays: true,
        createdAt: true,
        updatedAt: true,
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
    }),
    prisma.inventoryItem.count({ where }),
  ]);

  return { data, meta: buildPaginationMeta(page, limit, total) };
};

const getBySerialNumber = async (serialNumber: string, userRole?: UserRole) => {
  const isStaff = userRole === 'STAFF';
  const normalized = normalizeSerial(serialNumber);

  const item = await prisma.inventoryItem.findUnique({
    where: { serialNumber: normalized },
    select: {
      id: true,
      productId: true,
      purchaseId: true,
      serialNumber: true,
      condition: true,
      status: true,
      ...(!isStaff && { purchasePrice: true }),
      warrantyDays: true,
      createdAt: true,
      updatedAt: true,
      product: true,
      purchase: {
        select: {
          id: true,
          invoiceNumber: true,
          purchaseDate: true,
          supplier: { select: { id: true, name: true } },
        },
      },
      saleItem: {
        select: {
          id: true,
          saleId: true,
          salePrice: true,
          ...(!isStaff && { unitCost: true }),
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
