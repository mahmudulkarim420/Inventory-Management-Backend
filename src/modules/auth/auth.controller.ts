import { Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { catchAsync, sendResponse, AppError } from '../../utils/index.js';
import { AuthService } from './auth.service.js';
import config from '../../config/index.js';

const isProduction = config.node_env === 'production';

const accessTokenCookieOptions = {
  httpOnly: true,
  secure: isProduction,
  sameSite: isProduction ? ('none' as const) : ('lax' as const),
  path: '/',
  maxAge: 1 * 24 * 60 * 60 * 1000, // 1 day
};

const refreshTokenCookieOptions = {
  httpOnly: true,
  secure: isProduction,
  sameSite: isProduction ? ('none' as const) : ('lax' as const),
  path: '/',
  maxAge: 30 * 24 * 60 * 60 * 1000, // 30 days
};

const cookieClearOptions = {
  httpOnly: true,
  secure: isProduction,
  sameSite: isProduction ? ('none' as const) : ('lax' as const),
  path: '/',
};

const register = catchAsync(async (req: Request, res: Response) => {
  const result = await AuthService.registerUser(req.body);
  sendResponse(res, {
    statusCode: 201,
    success: true,
    message: 'User registered successfully',
    data: result,
  });
});

const login = catchAsync(async (req: Request, res: Response) => {
  const userAgent = req.headers['user-agent'];
  const ipAddress = req.ip || req.socket.remoteAddress;

  const result = await AuthService.loginUser(req.body, { userAgent, ipAddress });

  // Automatically save both accessToken and refreshToken in httpOnly cookies
  res.cookie('accessToken', result.accessToken, accessTokenCookieOptions);
  res.cookie('refreshToken', result.refreshToken, refreshTokenCookieOptions);

  sendResponse(res, {
    statusCode: 200,
    success: true,
    message: 'Login successful',
    data: {
      accessToken: result.accessToken,
      user: result.user,
    },
  });
});

const refreshToken = catchAsync(async (req: Request, res: Response) => {
  const token = req.cookies?.refreshToken || req.body?.refreshToken;
  if (!token) {
    throw new AppError(401, 'Unauthorized: No refresh token provided');
  }

  const result = await AuthService.refreshToken(token);

  // Update accessToken cookie
  res.cookie('accessToken', result.accessToken, accessTokenCookieOptions);

  sendResponse(res, {
    statusCode: 200,
    success: true,
    message: 'Access token refreshed successfully',
    data: result,
  });
});

const logout = catchAsync(async (req: Request, res: Response) => {
  let sessionId: string | undefined = req.user?.sessionId;
  const refreshToken = req.cookies?.refreshToken || req.body?.refreshToken;

  // Extract sessionId from tokens if not present in req.user
  if (!sessionId) {
    const rawToken =
      req.cookies?.accessToken ||
      (req.headers.authorization?.startsWith('Bearer ')
        ? req.headers.authorization.split(' ')[1]
        : undefined);

    if (rawToken) {
      try {
        const decoded = jwt.decode(rawToken) as jwt.JwtPayload | null;
        if (decoded?.sessionId) sessionId = decoded.sessionId;
      } catch {
        // Ignore decode errors
      }
    }
  }

  if (!sessionId && refreshToken) {
    try {
      const decoded = jwt.decode(refreshToken) as jwt.JwtPayload | null;
      if (decoded?.sessionId) sessionId = decoded.sessionId;
    } catch {
      // Ignore decode errors
    }
  }

  // Invalidate specific session in database
  await AuthService.logoutUser({ token: refreshToken, sessionId });

  // Clear both cookies safely across all subpaths
  res.clearCookie('accessToken', cookieClearOptions);
  res.clearCookie('refreshToken', cookieClearOptions);

  sendResponse(res, {
    statusCode: 200,
    success: true,
    message: 'Logged out successfully from this device',
  });
});

const logoutAll = catchAsync(async (req: Request, res: Response) => {
  const userId = req.user?.id;
  if (!userId) {
    throw new AppError(401, 'Unauthorized');
  }

  // Revoke all sessions for this user across all devices
  await AuthService.logoutAllDevices(userId);

  // Clear local cookies
  res.clearCookie('accessToken', cookieClearOptions);
  res.clearCookie('refreshToken', cookieClearOptions);

  sendResponse(res, {
    statusCode: 200,
    success: true,
    message: 'Logged out from all devices successfully',
  });
});

const revokeSession = catchAsync(async (req: Request, res: Response) => {
  const userId = req.user?.id as string;
  const sessionId = req.params.sessionId as string;

  await AuthService.revokeSession(userId, sessionId);

  sendResponse(res, {
    statusCode: 200,
    success: true,
    message: 'Device session revoked successfully',
  });
});

const getMe = catchAsync(async (req: Request, res: Response) => {
  sendResponse(res, {
    statusCode: 200,
    success: true,
    message: 'Profile retrieved successfully',
    data: req.user,
  });
});

const getSessions = catchAsync(async (req: Request, res: Response) => {
  const userId = req.user?.id as string;
  const sessions = await AuthService.getActiveSessions(userId);

  sendResponse(res, {
    statusCode: 200,
    success: true,
    message: 'Active devices/sessions retrieved successfully',
    data: sessions,
  });
});

export const AuthController = {
  register,
  login,
  refreshToken,
  logout,
  logoutAll,
  revokeSession,
  getMe,
  getSessions,
};
