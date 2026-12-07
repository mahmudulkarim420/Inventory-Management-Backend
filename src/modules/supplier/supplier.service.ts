import prisma from '../../config/prisma.js';
import { AppError } from '../../utils/index.js';
import { Prisma } from '@prisma/client';

const createSupplier = async (payload: {
  name: string;
  phone: string;
  email?: string;
  address?: string;
}) => prisma.supplier.create({ data: payload });

const getAllSuppliers = async (search?: string) => {
  return prisma.supplier.findMany({
    where: search
      ? {
          OR: [
            { name: { contains: search, mode: 'insensitive' } },
            { phone: { contains: search, mode: 'insensitive' } },
          ],
        }
      : undefined,
    orderBy: { createdAt: 'desc' },
  });
};

const getSupplierById = async (id: string) => {
  const supplier = await prisma.supplier.findUnique({
    where: { id },
    include: { purchases: { orderBy: { purchaseDate: 'desc' }, take: 10 } },
  });
  if (!supplier) throw new AppError(404, 'Supplier not found');
  return supplier;
};

const updateSupplier = async (id: string, payload: Prisma.SupplierUpdateInput) =>
  prisma.supplier.update({ where: { id }, data: payload });

const deleteSupplier = async (id: string) => prisma.supplier.delete({ where: { id } });

export const SupplierService = {
  createSupplier,
  getAllSuppliers,
  getSupplierById,
  updateSupplier,
  deleteSupplier,
};
