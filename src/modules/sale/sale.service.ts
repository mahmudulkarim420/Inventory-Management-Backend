import crypto from 'node:crypto';
import { ItemStatus, PaymentMethod, Prisma, UnitType } from '@prisma/client';
import prisma from '../../config/prisma.js';
import {
  AppError,
  buildPaginationMeta,
  computeSaleStatus,
  normalizePhone,
  parseDateRange,
  parsePagination,
  roundMoney,
  roundQty,
  validateUnitQuantity,
} from '../../utils/index.js';

type TSaleItemInput = {
  inventoryItemId: string;
  salePrice: number;
  quantity?: number;
};

type TCreateSaleInput = {
  customerId?: string;
  customerName?: string;
  customerPhone?: string;
  customerAddress?: string;
  paidAmount?: number;
  paymentMethod?: PaymentMethod;
  saleDate?: string;
  notes?: string;
  items: TSaleItemInput[];
};

const resolveCustomer = async (
  tx: Prisma.TransactionClient,
  payload: TCreateSaleInput,
): Promise<{ id: string; name: string; phone: string }> => {
  if (payload.customerId) {
    const existing = await tx.customer.findUnique({
      where: { id: payload.customerId },
      select: { id: true, name: true, phone: true },
    });
    if (!existing) {
      throw new AppError(404, 'Customer not found');
    }
    return existing;
  }

  const trimmedName = payload.customerName?.trim();
  const normalizedPhone = payload.customerPhone?.trim()
    ? normalizePhone(payload.customerPhone)
    : undefined;
  const trimmedAddress = payload.customerAddress?.trim() || undefined;

  if (!trimmedName && !normalizedPhone) {
    throw new AppError(400, 'Provide customerId or customerName / customerPhone');
  }

  // 1. Try match by normalized phone
  if (normalizedPhone) {
    const byPhone = await tx.customer.findUnique({
      where: { phone: normalizedPhone },
      select: { id: true, name: true, phone: true },
    });
    if (byPhone) return byPhone;
  }

  // 2. Try match by case-insensitive exact name
  if (trimmedName) {
    const byName = await tx.customer.findFirst({
      where: { name: { equals: trimmedName, mode: 'insensitive' } },
      select: { id: true, name: true, phone: true },
    });
    if (byName) return byName;
  }

  // 3. Auto-create new Customer record inside the transaction
  const autoPhone =
    normalizedPhone ?? `CUS-${Date.now()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;

  return tx.customer.create({
    data: {
      name: trimmedName || normalizedPhone!,
      phone: autoPhone,
      address: trimmedAddress,
    },
    select: { id: true, name: true, phone: true },
  });
};

type TLockedInventoryRow = {
  id: string;
  productId: string;
  unit: UnitType;
  quantity: Prisma.Decimal;
  status: ItemStatus;
  purchasePrice: Prisma.Decimal;
};

const generateInvoiceNumber = async (tx: Prisma.TransactionClient): Promise<string> => {
  const now = new Date();
  const dateStr = now.toISOString().slice(0, 10).replace(/-/g, '');
  const prefix = `INV-${dateStr}-`;

  const lastSale = await tx.sale.findFirst({
    where: { invoiceNumber: { startsWith: prefix } },
    orderBy: { invoiceNumber: 'desc' },
    select: { invoiceNumber: true },
  });

  const nextSeq = lastSale ? parseInt(lastSale.invoiceNumber.split('-')[2], 10) + 1 : 1;
  return `${prefix}${String(nextSeq).padStart(4, '0')}`;
};

const createSale = async (userId: string, payload: TCreateSaleInput) => {
  // 1. Validate & deduplicate inventoryItemId lines
  const seenIds = new Set<string>();
  const normalizedLines = payload.items.map((item) => {
    const inventoryItemId = item.inventoryItemId.trim();
    const salePrice = roundMoney(item.salePrice);

    if (seenIds.has(inventoryItemId)) {
      throw new AppError(400, 'Duplicate inventory items found in the sale request');
    }
    seenIds.add(inventoryItemId);

    return {
      inventoryItemId,
      rawQuantity: item.quantity ?? 1,
      salePrice,
    };
  });

  const requestedIds = normalizedLines.map((l) => l.inventoryItemId);

  // 2. Atomic Transaction: Verify customer & lock stock -> Validate unit qty -> Deduct -> Create Sale & SaleItems
  return prisma.$transaction(
    async (tx: Prisma.TransactionClient) => {
      const customer = await resolveCustomer(tx, payload);

      // Row-level lock on all target inventory items to prevent concurrent overselling
      const lockedRows = await tx.$queryRaw<TLockedInventoryRow[]>`
        SELECT id, "productId", unit, quantity, status, "purchasePrice"
        FROM "InventoryItem"
        WHERE id IN (${Prisma.join(requestedIds)})
        FOR UPDATE
      `;

      const lockedMap = new Map(lockedRows.map((row) => [row.id, row]));

      const stockUpdates: Array<{ id: string; nextQty: number; nextStatus: ItemStatus }> = [];
      let subTotal = 0;

      const saleItemsData = normalizedLines.map((line) => {
        const inv = lockedMap.get(line.inventoryItemId);
        if (!inv) {
          throw new AppError(404, `Inventory item not found: ${line.inventoryItemId}`);
        }

        if (inv.status !== 'AVAILABLE') {
          throw new AppError(
            400,
            `Stock entry ${inv.id} is not available for sale (status: ${inv.status})`,
          );
        }

        const requestedQty = validateUnitQuantity(
          line.rawQuantity,
          inv.unit,
          `Sale quantity for stock entry ${inv.id}`,
        );
        const availableQty = roundQty(inv.quantity);

        if (availableQty < requestedQty) {
          throw new AppError(
            400,
            `Insufficient stock for entry ${inv.id}: requested ${requestedQty} ${inv.unit}, available ${availableQty} ${inv.unit}`,
          );
        }

        const nextQty = roundQty(availableQty - requestedQty);
        stockUpdates.push({
          id: inv.id,
          nextQty: nextQty <= 0 ? 0 : nextQty,
          nextStatus: nextQty <= 0 ? 'SOLD' : 'AVAILABLE',
        });

        const lineTotal = roundMoney(line.salePrice * requestedQty);
        subTotal = roundMoney(subTotal + lineTotal);

        return {
          inventoryItemId: inv.id,
          unit: inv.unit,
          quantity: requestedQty,
          unitCost: roundMoney(inv.purchasePrice),
          salePrice: line.salePrice,
        };
      });

      const discount = 0;
      const totalAmount = subTotal;
      const paidAmount = roundMoney(payload.paidAmount ?? 0);
      if (paidAmount < 0 || paidAmount > totalAmount) {
        throw new AppError(400, 'Paid amount cannot be negative or exceed total invoice amount');
      }
      const dueAmount = roundMoney(totalAmount - paidAmount);
      const status = computeSaleStatus(totalAmount, paidAmount);

      // Apply atomic quantity updates
      await Promise.all(
        stockUpdates.map((upd) =>
          tx.inventoryItem.update({
            where: { id: upd.id },
            data: { quantity: upd.nextQty, status: upd.nextStatus },
          }),
        ),
      );

      const invoiceNumber = await generateInvoiceNumber(tx);

      const createdSale = await tx.sale.create({
        data: {
          invoiceNumber,
          customerId: customer.id,
          subTotal,
          discount,
          totalAmount,
          paidAmount,
          dueAmount,
          status,
          saleDate: payload.saleDate ? new Date(payload.saleDate) : new Date(),
          notes: payload.notes,
          createdById: userId,
        },
        select: {
          id: true,
          invoiceNumber: true,
          customerId: true,
          subTotal: true,
          totalAmount: true,
          paidAmount: true,
          dueAmount: true,
          status: true,
          saleDate: true,
          notes: true,
          createdAt: true,
        },
      });

      const [createdItems, initialPayment] = await Promise.all([
        tx.saleItem.createMany({
          data: saleItemsData.map((item) => ({
            saleId: createdSale.id,
            ...item,
          })),
        }),
        paidAmount > 0
          ? tx.customerPayment.create({
              data: {
                customerId: customer.id,
                saleId: createdSale.id,
                amount: paidAmount,
                paymentMethod: payload.paymentMethod || 'CASH',
                notes: 'Initial payment at time of sale',
              },
            })
          : Promise.resolve(null),
      ]);

      return {
        ...createdSale,
        customer,
        itemsCount: createdItems.count,
        payments: initialPayment ? [initialPayment] : [],
      };
    },
    { maxWait: 10000, timeout: 20000 },
  );
};

const getAllSales = async (query: {
  customerId?: string;
  dueOnly?: string;
  search?: string;
  startDate?: string;
  endDate?: string;
  page?: string;
  limit?: string;
}) => {
  const { page, limit, skip } = parsePagination(query);
  const search = query.search?.trim();

  const dateRange = parseDateRange(query.startDate, query.endDate);

  const where: Prisma.SaleWhereInput = {
    ...(query.customerId && { customerId: query.customerId }),
    ...(query.dueOnly === 'true' && { dueAmount: { gt: 0 } }),
    ...(search && {
      OR: [
        { invoiceNumber: { contains: search, mode: 'insensitive' } },
        { notes: { contains: search, mode: 'insensitive' } },
        { customer: { name: { contains: search, mode: 'insensitive' } } },
        { customer: { phone: { contains: search, mode: 'insensitive' } } },
      ],
    }),
    ...(dateRange && { saleDate: dateRange }),
  };

  const [data, total] = await Promise.all([
    prisma.sale.findMany({
      where,
      skip,
      take: limit,
      select: {
        id: true,
        invoiceNumber: true,
        customerId: true,
        subTotal: true,
        totalAmount: true,
        paidAmount: true,
        dueAmount: true,
        status: true,
        saleDate: true,
        createdAt: true,
        customer: { select: { id: true, name: true, phone: true } },
        createdBy: { select: { id: true, name: true } },
        items: {
          select: {
            quantity: true,
            unit: true,
            salePrice: true,
          },
        },
        _count: { select: { items: true } },
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    }),
    prisma.sale.count({ where }),
  ]);

  return { data, meta: buildPaginationMeta(page, limit, total) };
};

const getSaleById = async (id: string) => {
  const sale = await prisma.sale.findUnique({
    where: { id },
    include: {
      customer: { select: { id: true, name: true, phone: true, email: true, address: true } },
      createdBy: { select: { id: true, name: true, role: true } },
      items: {
        select: {
          id: true,
          saleId: true,
          inventoryItemId: true,
          quantity: true,
          unit: true,
          salePrice: true,
          unitCost: true,
          inventoryItem: {
            select: {
              id: true,
              unit: true,
              status: true,
              purchasePrice: true,
              product: {
                select: {
                  id: true,
                  name: true,
                  category: true,
                  brand: true,
                  model: true,
                  unit: true,
                },
              },
            },
          },
        },
      },
      payments: { orderBy: { paymentDate: 'desc' } },
    },
  });

  if (!sale) throw new AppError(404, 'Invoice / Sale not found');
  return sale;
};

export const SaleService = { createSale, getAllSales, getSaleById };
