import crypto from 'node:crypto';
import { NextFunction, Request, Response } from 'express';
import AppError from '../utils/AppError.js';

const DEFAULT_TTL_MS = 5_000;
const recentRequests = new Map<string, number>();

/**
 * Short-window idempotency / double-submit guard.
 * Blocks identical mutations from the same user/IP within 5 seconds
 * (or matching an explicit Idempotency-Key header).
 */
export const idempotencyGuard = (ttlMs = DEFAULT_TTL_MS) => {
  return (req: Request, res: Response, next: NextFunction): void => {
    const now = Date.now();

    // Prune expired entries opportunistically
    if (recentRequests.size > 500) {
      for (const [k, expiresAt] of recentRequests) {
        if (expiresAt <= now) recentRequests.delete(k);
      }
    }

    const actor = req.user?.id || req.ip || 'anonymous';
    const explicitKey = req.header('idempotency-key')?.trim();
    const rawFingerprint = explicitKey
      ? `${actor}:${req.method}:${req.baseUrl}${req.path}:key:${explicitKey}`
      : `${actor}:${req.method}:${req.baseUrl}${req.path}:${JSON.stringify(req.body ?? {})}`;

    const hash = crypto.createHash('sha256').update(rawFingerprint).digest('hex');
    const existingExpiry = recentRequests.get(hash);

    if (existingExpiry && existingExpiry > now) {
      return next(
        new AppError(409, 'Duplicate submission detected. Please wait a few seconds before retrying.'),
      );
    }

    recentRequests.set(hash, now + ttlMs);

    // If the request fails (4xx/5xx), release the lock immediately so the user can fix & retry
    res.on('finish', () => {
      if (res.statusCode >= 400) {
        recentRequests.delete(hash);
      }
    });

    next();
  };
};
