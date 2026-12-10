import { Prisma, SaleStatus } from '@prisma/client';

/**
 * Round a numeric or Decimal value cleanly to 2 decimal places
 * to prevent IEEE-754 floating-point drift in financial math.
 */
export const roundMoney = (val: number | string | Prisma.Decimal): number => {
  const num = Number(val);
  if (!Number.isFinite(num)) return 0;
  return Math.round((num + Number.EPSILON) * 100) / 100;
};

/**
 * Deterministically compute invoice payment status from rounded totals.
 */
export const computeSaleStatus = (totalAmount: number, paidAmount: number): SaleStatus => {
  const total = roundMoney(totalAmount);
  const paid = roundMoney(paidAmount);

  if (total <= 0 || paid >= total) return 'PAID';
  if (paid > 0) return 'PARTIAL';
  return 'UNPAID';
};
