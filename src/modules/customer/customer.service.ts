import { Prisma } from '@prisma/client';
import prisma from '../../config/prisma.js';
import {
  AppError,
  buildPaginationMeta,
  normalizePhone,
  parsePagination,
  roundMoney,
} from '../../utils/index.js';

const createCustomer = async (payload: {
  name: string;
  phone: string;
  email?: string;
  address?: string;
}) => {
  const phone = normalizePhone(payload.phone);
  const existing = await prisma.customer.findUnique({ where: { phone }, select: { id: true } });
  if (existing) {
    throw new AppError(409, 'A customer with this phone number already exists');
  }

  return prisma.customer.create({
    data: {
      name: payload.name.trim(),
      phone,
      email: payload.email?.trim() || undefined,
      address: payload.address?.trim() || undefined,
    },
  });
};

const getAllCustomers = async (query: { search?: string; page?: string; limit?: string }) => {
  const { page, limit, skip } = parsePagination(query);
  const search = query.search?.trim();

  const where: Prisma.CustomerWhereInput = search
    ? {
        OR: [
          { name: { contains: search, mode: 'insensitive' } },
          { phone: { contains: normalizePhone(search), mode: 'insensitive' } },
          { email: { contains: search, mode: 'insensitive' } },
        ],
      }
    : {};

  const [customers, total] = await Promise.all([
    prisma.customer.findMany({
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
        _count: { select: { sales: true } },
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    }),
    prisma.customer.count({ where }),
  ]);

  const customerIds = customers.map((c) => c.id);
  const salesGroups = customerIds.length
    ? await prisma.sale.groupBy({
        by: ['customerId'],
        where: { customerId: { in: customerIds } },
        _sum: { totalAmount: true, paidAmount: true, dueAmount: true },
        _count: { id: true },
      })
    : [];

  const totalsMap = new Map(
    salesGroups.map((g) => [
      g.customerId,
      {
        totalBills: g._count.id,
        totalPurchased: roundMoney(g._sum.totalAmount ?? 0),
        totalSales: roundMoney(g._sum.totalAmount ?? 0),
        totalPaid: roundMoney(g._sum.paidAmount ?? 0),
        totalDue: roundMoney(g._sum.dueAmount ?? 0),
      },
    ]),
  );

  const data = customers.map((customer) => {
    const totals = totalsMap.get(customer.id) ?? {
      totalBills: 0,
      totalPurchased: 0,
      totalSales: 0,
      totalPaid: 0,
      totalDue: 0,
    };
    return { ...customer, ...totals };
  });

  return { data, meta: buildPaginationMeta(page, limit, total) };
};

const getCustomerById = async (id: string) => {
  const customer = await prisma.customer.findUnique({
    where: { id },
    include: {
      sales: {
        orderBy: { saleDate: 'desc' },
        select: {
          id: true,
          invoiceNumber: true,
          subTotal: true,
          discount: true,
          totalAmount: true,
          paidAmount: true,
          dueAmount: true,
          status: true,
          saleDate: true,
          items: {
            select: {
              id: true,
              quantity: true,
              unit: true,
              salePrice: true,
              inventoryItem: {
                select: {
                  id: true,
                  unit: true,
                  condition: true,
                  product: {
                    select: { id: true, name: true, category: true, brand: true, unit: true },
                  },
                },
              },
            },
          },
        },
      },
      payments: { orderBy: { paymentDate: 'desc' } },
    },
  });
  if (!customer) throw new AppError(404, 'Customer not found');

  const totalDue = roundMoney(customer.sales.reduce((sum, s) => sum + Number(s.dueAmount), 0));
  return { ...customer, totalDue };
};

const updateCustomer = async (
  id: string,
  payload: { name?: string; phone?: string; email?: string; address?: string },
) => {
  const existing = await prisma.customer.findUnique({ where: { id }, select: { id: true } });
  if (!existing) throw new AppError(404, 'Customer not found');

  const normalizedPhone = payload.phone !== undefined ? normalizePhone(payload.phone) : undefined;
  if (normalizedPhone) {
    const duplicate = await prisma.customer.findFirst({
      where: { phone: normalizedPhone, id: { not: id } },
      select: { id: true },
    });
    if (duplicate) {
      throw new AppError(409, 'A customer with this phone number already exists');
    }
  }

  return prisma.customer.update({
    where: { id },
    data: {
      ...(payload.name !== undefined && { name: payload.name.trim() }),
      ...(normalizedPhone !== undefined && { phone: normalizedPhone }),
      ...(payload.email !== undefined && { email: payload.email.trim() }),
      ...(payload.address !== undefined && { address: payload.address.trim() }),
    },
  });
};

const deleteCustomer = async (id: string) => {
  const existing = await prisma.customer.findUnique({ where: { id }, select: { id: true } });
  if (!existing) throw new AppError(404, 'Customer not found');

  const [saleCount, paymentCount] = await Promise.all([
    prisma.sale.count({ where: { customerId: id } }),
    prisma.customerPayment.count({ where: { customerId: id } }),
  ]);

  if (saleCount > 0 || paymentCount > 0) {
    throw new AppError(
      400,
      `Cannot delete customer: ${saleCount} sale(s) and ${paymentCount} payment(s) are linked to this customer`,
    );
  }

  return prisma.customer.delete({ where: { id } });
};

export const CustomerService = {
  createCustomer,
  getAllCustomers,
  getCustomerById,
  updateCustomer,
  deleteCustomer,
};
