import { Prisma } from '@prisma/client';
import prisma from '../../config/prisma.js';
import {
  AppError,
  buildPaginationMeta,
  normalizePhone,
  parsePagination,
} from '../../utils/index.js';

const createSupplier = async (payload: {
  name: string;
  phone: string;
  email?: string;
  address?: string;
}) => {
  const phone = normalizePhone(payload.phone);
  const existing = await prisma.supplier.findUnique({ where: { phone }, select: { id: true } });
  if (existing) {
    throw new AppError(409, 'A supplier with this phone number already exists');
  }

  return prisma.supplier.create({
    data: {
      name: payload.name.trim(),
      phone,
      email: payload.email?.trim() || undefined,
      address: payload.address?.trim() || undefined,
    },
  });
};

const getAllSuppliers = async (query: { search?: string; page?: string; limit?: string }) => {
  const { page, limit, skip } = parsePagination(query);
  const search = query.search?.trim();

  const where: Prisma.SupplierWhereInput = search
    ? {
        OR: [
          { name: { contains: search, mode: 'insensitive' } },
          { phone: { contains: normalizePhone(search), mode: 'insensitive' } },
        ],
      }
    : {};

  const [data, total] = await Promise.all([
    prisma.supplier.findMany({
      where,
      skip,
      take: limit,
      select: {
        id: true,
        name: true,
        phone: true,
        email: true,
        address: true,
        createdAt: true,
      },
      orderBy: { createdAt: 'desc' },
    }),
    prisma.supplier.count({ where }),
  ]);

  return { data, meta: buildPaginationMeta(page, limit, total) };
};

const getSupplierById = async (id: string) => {
  const supplier = await prisma.supplier.findUnique({
    where: { id },
    include: { purchases: { orderBy: { purchaseDate: 'desc' }, take: 10 } },
  });
  if (!supplier) throw new AppError(404, 'Supplier not found');
  return supplier;
};

const updateSupplier = async (
  id: string,
  payload: { name?: string; phone?: string; email?: string; address?: string },
) => {
  const existing = await prisma.supplier.findUnique({ where: { id }, select: { id: true } });
  if (!existing) throw new AppError(404, 'Supplier not found');

  const normalizedPhone = payload.phone !== undefined ? normalizePhone(payload.phone) : undefined;
  if (normalizedPhone) {
    const duplicate = await prisma.supplier.findFirst({
      where: { phone: normalizedPhone, id: { not: id } },
      select: { id: true },
    });
    if (duplicate) {
      throw new AppError(409, 'A supplier with this phone number already exists');
    }
  }

  return prisma.supplier.update({
    where: { id },
    data: {
      ...(payload.name !== undefined && { name: payload.name.trim() }),
      ...(normalizedPhone !== undefined && { phone: normalizedPhone }),
      ...(payload.email !== undefined && { email: payload.email.trim() }),
      ...(payload.address !== undefined && { address: payload.address.trim() }),
    },
  });
};

const deleteSupplier = async (id: string) => {
  const existing = await prisma.supplier.findUnique({ where: { id }, select: { id: true } });
  if (!existing) throw new AppError(404, 'Supplier not found');

  const purchaseCount = await prisma.purchase.count({ where: { supplierId: id } });
  if (purchaseCount > 0) {
    throw new AppError(
      400,
      `Cannot delete supplier: ${purchaseCount} purchase record(s) are linked to this supplier`,
    );
  }

  return prisma.supplier.delete({ where: { id } });
};

export const SupplierService = {
  createSupplier,
  getAllSuppliers,
  getSupplierById,
  updateSupplier,
  deleteSupplier,
};
