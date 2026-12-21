export type TPaginationParams = {
  page: number;
  limit: number;
  skip: number;
};

export type TPaginationMeta = {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
};

/**
 * Parse `?page=1&limit=20` with safe defaults (page=1, limit=20, configurable maxLimit).
 */
export const parsePagination = (
  query: { page?: unknown; limit?: unknown },
  maxLimit = 100,
): TPaginationParams => {
  const parsedPage = Number.parseInt(String(query.page ?? '1'), 10);
  const parsedLimit = Number.parseInt(String(query.limit ?? '20'), 10);

  const page = Number.isFinite(parsedPage) && parsedPage >= 1 ? parsedPage : 1;
  const limit =
    Number.isFinite(parsedLimit) && parsedLimit >= 1 ? Math.min(maxLimit, parsedLimit) : 20;
  const skip = (page - 1) * limit;

  return { page, limit, skip };
};

export const buildPaginationMeta = (
  page: number,
  limit: number,
  total: number,
): TPaginationMeta => ({
  page,
  limit,
  total,
  totalPages: Math.max(1, Math.ceil(total / limit)),
});
