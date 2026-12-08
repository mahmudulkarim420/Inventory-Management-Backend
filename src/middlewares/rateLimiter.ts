import rateLimit from 'express-rate-limit';
import config from '../config/index.js';

// General API rate limiter (protects server from abuse / DoS without blocking normal dashboard browsing)
export const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  limit: 1000, // High ceiling for concurrent dashboard/module requests
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  skip: (req) =>
    config.node_env === 'development' ||
    req.path === '/v1/auth/me' ||
    req.path === '/auth/me',
  message: {
    success: false,
    message: 'Too many requests from this IP, please try again after 15 minutes',
  },
});

// Stricter limiter ONLY for credential-submission endpoints (failed attempts count toward brute-force lock)
export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  limit: 15, // Limit each IP to 15 failed login/register attempts per 15 minutes
  skipSuccessfulRequests: true,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Too many failed authentication attempts from this IP, please try again after 15 minutes',
  },
});
