import prisma from '../../config/prisma.js';
import { AppError } from '../../utils/index.js';
import { Prisma } from '@prisma/client';

const createCustomer = async (payload: {
  name: string;
  phone: string;
  email?: string;
  address?: string;
}) => prisma.customer.create({ data: payload });

const getAllCustomers = async (search?: string) => {
  const customers = await prisma.customer.findMany({
    where: search
      ? {
          OR: [
            { name: { contains: search, mode: 'insensitive' } },
            { phone: { contains: search, mode: 'insensitive' } },
          ],
        }
      : undefined,
    include: {
      sales: { select: { totalAmount: true, paidAmount: true, dueAmount: true } },
    },
    orderBy: { createdAt: 'desc' },
  });

  return customers.map(({ sales, ...customer }) => {
    const totalDue = sales.reduce((sum, s) => sum + Number(s.dueAmount), 0);
    const totalPurchased = sales.reduce((sum, s) => sum + Number(s.totalAmount), 0);
    return { ...customer, totalPurchased, totalDue };
  });
};

const getCustomerById = async (id: string) => {
  const customer = await prisma.customer.findUnique({
    where: { id },
    include: {
      sales: {
        orderBy: { saleDate: 'desc' },
        include: { items: { include: { inventoryItem: { include: { product: true } } } } },
      },
      payments: { orderBy: { paymentDate: 'desc' } },
    },
  });
  if (!customer) throw new AppError(404, 'Customer not found');

  const totalDue = customer.sales.reduce((sum, s) => sum + Number(s.dueAmount), 0);
  return { ...customer, totalDue };
};

const updateCustomer = async (id: string, payload: Prisma.CustomerUpdateInput) =>
  prisma.customer.update({ where: { id }, data: payload });

const deleteCustomer = async (id: string) => prisma.customer.delete({ where: { id } });

export const CustomerService = {
  createCustomer,
  getAllCustomers,
  getCustomerById,
  updateCustomer,
  deleteCustomer,
};
