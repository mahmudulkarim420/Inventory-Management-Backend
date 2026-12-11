import { NextFunction, Request, Response } from 'express';
import jwt, { JwtPayload } from 'jsonwebtoken';
import { UserRole } from '@prisma/client';
import config from '../config/index.js';
import AppError from '../utils/AppError.js';
import prisma from '../config/prisma.js';
import catchAsync from '../utils/catchAsync.js';

declare global {
  namespace Express {
    interface Request {
      user?: JwtPayload & { id: string; sessionId?: string; role: UserRole; email: string };
    }
  }
}

const auth = (...requiredRoles: UserRole[]) => {
  return catchAsync(async (req: Request, _res: Response, next: NextFunction) => {
    let token: string | undefined;

    // Check Authorization header first
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      token = authHeader.split(' ')[1];
    } else if (req.cookies && req.cookies.accessToken) {
      // Check cookies for accessToken
      token = req.cookies.accessToken;
    }

    if (!token) {
      throw new AppError(401, 'Unauthorized: No token provided');
    }

    const decoded = jwt.verify(token, config.jwt_secret) as JwtPayload & {
      id: string;
      sessionId?: string;
      role: UserRole;
      email: string;
    };

    // A token without a user id is malformed — treat as unauthorized (401)
    // rather than letting prisma.user.findUnique throw a 400/500.
    if (!decoded.id) {
      throw new AppError(401, 'Unauthorized: Invalid token payload');
    }

    // Verify user exists and is active. A deleted/deactivated user MUST return
    // 401 so the frontend's 401 interceptor reliably logs the session out.
    const user = await prisma.user.findUnique({ where: { id: decoded.id } });
    if (!user || !user.isActive) {
      throw new AppError(401, 'User does not exist or is deactivated');
    }

    // Verify active session: if a 4th device logged in, this session was revoked
    if (decoded.sessionId) {
      const session = await prisma.session.findUnique({
        where: { id: decoded.sessionId },
      });
      if (!session || session.expiresAt < new Date()) {
        throw new AppError(401, 'Unauthorized: Session has expired or logged in from another device');
      }
    }

    if (requiredRoles.length && !requiredRoles.includes(user.role)) {
      throw new AppError(403, 'Forbidden: You do not have permission');
    }

    req.user = {
      id: user.id,
      sessionId: decoded.sessionId,
      role: user.role,
      email: user.email,
    };
    next();
  });
};

export default auth;
