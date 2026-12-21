import { Prisma } from '@prisma/client';
import prisma from '../../config/prisma.js';
import {
  AppError,
  buildPaginationMeta,
  normalizePhone,
  parsePagination,
  roundMoney,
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
          { email: { contains: search, mode: 'insensitive' } },
        ],
      }
    : {};

  const [suppliers, total] = await Promise.all([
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
        _count: { select: { purchases: true } },
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    }),
    prisma.supplier.count({ where }),
  ]);

  const supplierIds = suppliers.map((s) => s.id);
  const purchaseGroups = supplierIds.length
    ? await prisma.purchase.groupBy({
        by: ['supplierId'],
        where: { supplierId: { in: supplierIds } },
        _sum: { totalAmount: true, paidAmount: true, dueAmount: true },
        _count: { id: true },
      })
    : [];

  const totalsMap = new Map(
    purchaseGroups.map((g) => [
      g.supplierId,
      {
        totalBills: g._count.id,
        totalPurchased: roundMoney(g._sum.totalAmount ?? 0),
        totalPaid: roundMoney(g._sum.paidAmount ?? 0),
        totalDue: roundMoney(g._sum.dueAmount ?? 0),
      },
    ]),
  );

  const data = suppliers.map((supplier) => {
    const totals = totalsMap.get(supplier.id) ?? {
      totalBills: 0,
      totalPurchased: 0,
      totalPaid: 0,
      totalDue: 0,
    };
    return { ...supplier, ...totals };
  });

  return { data, meta: buildPaginationMeta(page, limit, total) };
};

const getSupplierById = async (id: string) => {
  const [supplier, agg] = await Promise.all([
    prisma.supplier.findUnique({
      where: { id },
      include: {
        purchases: {
          orderBy: { purchaseDate: 'desc' },
          take: 20,
          select: {
            id: true,
            invoiceNumber: true,
            totalAmount: true,
            paidAmount: true,
            dueAmount: true,
            status: true,
            purchaseDate: true,
            notes: true,
          },
        },
        payments: {
          orderBy: { paymentDate: 'desc' },
          take: 20,
          select: {
            id: true,
            purchaseId: true,
            amount: true,
            paymentMethod: true,
            paymentDate: true,
            notes: true,
          },
        },
      },
    }),
    prisma.purchase.aggregate({
      where: { supplierId: id },
      _sum: { totalAmount: true, paidAmount: true, dueAmount: true },
    }),
  ]);

  if (!supplier) throw new AppError(404, 'Supplier not found');

  return {
    ...supplier,
    totalPurchased: roundMoney(agg._sum.totalAmount ?? 0),
    totalPaid: roundMoney(agg._sum.paidAmount ?? 0),
    totalDue: roundMoney(agg._sum.dueAmount ?? 0),
  };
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

  const [purchaseCount, paymentCount] = await Promise.all([
    prisma.purchase.count({ where: { supplierId: id } }),
    prisma.supplierPayment.count({ where: { supplierId: id } }),
  ]);

  if (purchaseCount > 0 || paymentCount > 0) {
    throw new AppError(
      400,
      `Cannot delete supplier: ${purchaseCount} purchase(s) and ${paymentCount} payment(s) are linked to this supplier`,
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
