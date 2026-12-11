import { ItemStatus, PaymentMethod, Prisma } from '@prisma/client';
import prisma from '../../config/prisma.js';
import {
  AppError,
  buildPaginationMeta,
  computeSaleStatus,
  normalizeSerial,
  parsePagination,
  roundMoney,
} from '../../utils/index.js';

type TSaleItemInput = {
  inventoryItemId?: string;
  serialNumber?: string;
  salePrice: number;
  quantity?: number;
};

type TCreateSaleInput = {
  customerId: string;
  discount?: number;
  paidAmount?: number;
  paymentMethod?: PaymentMethod;
  saleDate?: string;
  notes?: string;
  items: TSaleItemInput[];
};

type TLockedInventoryRow = {
  id: string;
  serialNumber: string;
  isSerialized: boolean;
  quantity: number;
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
  // 1. Normalize line items & validate no duplicate identifiers in the request
  const seenIds = new Set<string>();
  const seenSerials = new Set<string>();

  const normalizedLines = payload.items.map((item) => {
    const inventoryItemId = item.inventoryItemId?.trim();
    const serialNumber = item.serialNumber ? normalizeSerial(item.serialNumber) : undefined;
    const quantity = item.quantity ?? 1;
    const salePrice = roundMoney(item.salePrice);

    if (!inventoryItemId && !serialNumber) {
      throw new AppError(400, 'Each sale item must include inventoryItemId or serialNumber');
    }
    if (!Number.isInteger(quantity) || quantity < 1) {
      throw new AppError(400, 'Quantity must be an integer >= 1');
    }

    if (inventoryItemId) {
      if (seenIds.has(inventoryItemId)) {
        throw new AppError(400, 'Duplicate inventory items found in the sale request');
      }
      seenIds.add(inventoryItemId);
    }
    if (serialNumber) {
      if (seenSerials.has(serialNumber)) {
        throw new AppError(400, 'Duplicate serial numbers found in the sale request');
      }
      seenSerials.add(serialNumber);
    }

    return {
      inventoryItemId,
      serialNumber,
      quantity,
      salePrice,
      lineSubtotal: roundMoney(salePrice * quantity),
    };
  });

  // 2. Calculate & validate monetary totals with 2-decimal precision
  const subTotal = roundMoney(
    normalizedLines.reduce((sum, item) => sum + item.lineSubtotal, 0),
  );
  const discount = roundMoney(payload.discount ?? 0);
  if (discount < 0 || discount > subTotal) {
    throw new AppError(400, 'Discount cannot be negative or exceed subtotal');
  }

  const totalAmount = roundMoney(subTotal - discount);
  const paidAmount = roundMoney(payload.paidAmount ?? 0);
  if (paidAmount < 0 || paidAmount > totalAmount) {
    throw new AppError(400, 'Paid amount cannot be negative or exceed total invoice amount');
  }
  const dueAmount = roundMoney(totalAmount - paidAmount);
  const status = computeSaleStatus(totalAmount, paidAmount);

  const requestedIds = normalizedLines
    .map((l) => l.inventoryItemId)
    .filter((id): id is string => Boolean(id));
  const requestedSerials = normalizedLines
    .map((l) => l.serialNumber)
    .filter((s): s is string => Boolean(s));

  // 3. Atomic Transaction: Fetch & row-lock stock -> Deduct quantities -> Create Sale & SaleItems
  return prisma.$transaction(
    async (tx: Prisma.TransactionClient) => {
      const [customer, matchedItems] = await Promise.all([
        tx.customer.findUnique({
          where: { id: payload.customerId },
          select: { id: true, name: true, phone: true },
        }),
        tx.inventoryItem.findMany({
          where: {
            OR: [
              ...(requestedIds.length ? [{ id: { in: requestedIds } }] : []),
              ...(requestedSerials.length ? [{ serialNumber: { in: requestedSerials } }] : []),
            ],
          },
          select: {
            id: true,
            serialNumber: true,
          },
        }),
      ]);

      if (!customer) {
        throw new AppError(404, 'Customer not found');
      }

      const byId = new Map(matchedItems.map((i) => [i.id, i]));
      const bySerial = new Map(matchedItems.map((i) => [i.serialNumber, i]));

      const resolvedLineIds: string[] = [];
      const resolvedUniqueIds = new Set<string>();
      for (const line of normalizedLines) {
        const match = line.inventoryItemId
          ? byId.get(line.inventoryItemId)
          : bySerial.get(line.serialNumber!);

        if (!match) {
          throw new AppError(
            404,
            `Inventory item not found: ${line.inventoryItemId || line.serialNumber}`,
          );
        }
        if (resolvedUniqueIds.has(match.id)) {
          throw new AppError(400, 'Duplicate inventory items found in the sale request');
        }
        resolvedUniqueIds.add(match.id);
        resolvedLineIds.push(match.id);
      }

      // Row-level lock on all target inventory items to prevent concurrent overselling
      const lockedRows = await tx.$queryRaw<TLockedInventoryRow[]>`
        SELECT id, "serialNumber", "isSerialized", quantity, status, "purchasePrice"
        FROM "InventoryItem"
        WHERE id IN (${Prisma.join(resolvedLineIds)})
        FOR UPDATE
      `;

      const lockedMap = new Map(lockedRows.map((row) => [row.id, row]));

      const serializedIdsToSell: string[] = [];
      const batchUpdates: Array<{ id: string; nextQty: number; nextStatus: ItemStatus }> = [];

      const saleItemsData = normalizedLines.map((line, index) => {
        const inv = lockedMap.get(resolvedLineIds[index]);
        if (!inv) {
          throw new AppError(404, `Inventory item not found: ${resolvedLineIds[index]}`);
        }

        if (inv.status !== 'AVAILABLE') {
          throw new AppError(
            400,
            `Unit ${inv.serialNumber} is not available for sale (status: ${inv.status})`,
          );
        }

        if (inv.isSerialized) {
          if (line.quantity !== 1) {
            throw new AppError(
              400,
              `Serialized item ${inv.serialNumber} can only be sold with quantity 1`,
            );
          }
          if (inv.quantity < 1) {
            throw new AppError(400, `Serialized item ${inv.serialNumber} has no available stock`);
          }
          serializedIdsToSell.push(inv.id);
        } else {
          if (inv.quantity < line.quantity) {
            throw new AppError(
              400,
              `Insufficient stock for batch ${inv.serialNumber}: requested ${line.quantity}, available ${inv.quantity}`,
            );
          }
          const nextQty = inv.quantity - line.quantity;
          batchUpdates.push({
            id: inv.id,
            nextQty,
            nextStatus: nextQty === 0 ? 'SOLD' : 'AVAILABLE',
          });
        }

        return {
          inventoryItemId: inv.id,
          quantity: line.quantity,
          unitCost: roundMoney(inv.purchasePrice),
          salePrice: line.salePrice,
        };
      });

      // Apply stock updates atomically
      if (serializedIdsToSell.length > 0) {
        const res = await tx.inventoryItem.updateMany({
          where: { id: { in: serializedIdsToSell }, status: 'AVAILABLE', quantity: { gte: 1 } },
          data: { quantity: 0, status: 'SOLD' },
        });
        if (res.count !== serializedIdsToSell.length) {
          throw new AppError(409, 'One or more serialized units were just sold by another transaction');
        }
      }

      if (batchUpdates.length > 0) {
        await Promise.all(
          batchUpdates.map((upd) =>
            tx.inventoryItem.update({
              where: { id: upd.id },
              data: { quantity: upd.nextQty, status: upd.nextStatus },
            }),
          ),
        );
      }

      const invoiceNumber = await generateInvoiceNumber(tx);

      const createdSale = await tx.sale.create({
        data: {
          invoiceNumber,
          customerId: payload.customerId,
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
          discount: true,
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
                customerId: payload.customerId,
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
  startDate?: string;
  endDate?: string;
  page?: string;
  limit?: string;
}) => {
  const { page, limit, skip } = parsePagination(query);
  const where: Prisma.SaleWhereInput = {
    ...(query.customerId && { customerId: query.customerId }),
    ...(query.dueOnly === 'true' && { dueAmount: { gt: 0 } }),
    ...(query.startDate || query.endDate
      ? {
          saleDate: {
            ...(query.startDate && { gte: new Date(query.startDate) }),
            ...(query.endDate && { lte: new Date(query.endDate) }),
          },
        }
      : {}),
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
        discount: true,
        totalAmount: true,
        paidAmount: true,
        dueAmount: true,
        status: true,
        saleDate: true,
        createdAt: true,
        customer: { select: { id: true, name: true, phone: true } },
        createdBy: { select: { id: true, name: true } },
        _count: { select: { items: true } },
      },
      orderBy: { saleDate: 'desc' },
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
          salePrice: true,
          unitCost: true,
          inventoryItem: {
            select: {
              id: true,
              isSerialized: true,
              serialNumber: true,
              condition: true,
              status: true,
              warrantyDays: true,
              purchasePrice: true,
              product: {
                select: { id: true, name: true, category: true, brand: true, model: true },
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
