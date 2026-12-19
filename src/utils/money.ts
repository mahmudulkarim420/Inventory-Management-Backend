import { Prisma, SaleStatus, UnitType } from '@prisma/client';
import AppError from './AppError.js';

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
 * Round a quantity value cleanly to 3 decimal places
 * (supporting grams like 1.250 kg without IEEE-754 drift).
 */
export const roundQty = (val: number | string | Prisma.Decimal): number => {
  const num = Number(val);
  if (!Number.isFinite(num)) return 0;
  return Math.round((num + Number.EPSILON) * 1000) / 1000;
};

/**
 * Validate and normalize quantity according to product UnitType:
 * - PCS: must be a positive whole integer
 * - KG: positive number with up to 3 decimal places
 */
export const validateUnitQuantity = (
  rawQty: number,
  unit: UnitType,
  contextLabel = 'Quantity',
): number => {
  const qty = Number(rawQty);
  if (!Number.isFinite(qty) || qty <= 0) {
    throw new AppError(400, `${contextLabel} must be greater than 0`);
  }

  if (unit === 'PCS') {
    if (!Number.isInteger(qty)) {
      throw new AppError(
        400,
        `${contextLabel} must be a whole integer for products measured in PCS`,
      );
    }
    return qty;
  }

  // KG: reject values with more than 3 decimal places
  const scaled = qty * 1000;
  if (Math.abs(scaled - Math.round(scaled)) > 1e-6) {
    throw new AppError(
      400,
      `${contextLabel} can have at most 3 decimal places for products measured in KG`,
    );
  }

  return roundQty(qty);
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
