export type TDateRangeResult = {
  gte?: Date;
  lte?: Date;
};

/**
 * Parse optional ISO date strings (e.g. "2026-12-01" or full ISO timestamps)
 * into inclusive UTC day boundaries:
 * - startDate -> 00:00:00.000Z (when date-only)
 * - endDate   -> 23:59:59.999Z (when date-only)
 */
export const parseDateRange = (
  startDate?: string,
  endDate?: string,
): TDateRangeResult | undefined => {
  const result: TDateRangeResult = {};

  if (startDate && startDate.trim()) {
    const raw = startDate.trim();
    const parsed = /^\d{4}-\d{2}-\d{2}$/.test(raw)
      ? new Date(`${raw}T00:00:00.000Z`)
      : new Date(raw);
    if (!Number.isNaN(parsed.getTime())) {
      result.gte = parsed;
    }
  }

  if (endDate && endDate.trim()) {
    const raw = endDate.trim();
    const parsed = /^\d{4}-\d{2}-\d{2}$/.test(raw)
      ? new Date(`${raw}T23:59:59.999Z`)
      : new Date(raw);
    if (!Number.isNaN(parsed.getTime())) {
      result.lte = parsed;
    }
  }

  if (!result.gte && !result.lte) {
    return undefined;
  }

  return result;
};
