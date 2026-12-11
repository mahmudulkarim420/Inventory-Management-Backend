import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import prisma from '../../config/prisma.js';
import config from '../../config/index.js';
import { AppError } from '../../utils/index.js';

const MAX_ACTIVE_DEVICES = 3;

const registerUser = async (payload: {
  name: string;
  email: string;
  password: string;
}) => {
  const hashedPassword = await bcrypt.hash(payload.password, config.bcrypt_salt_rounds);

  const user = await prisma.user.create({
    data: {
      name: payload.name,
      email: payload.email,
      password: hashedPassword,
      role: 'OWNER',
    },
    select: { id: true, name: true, email: true, role: true, createdAt: true },
  });

  return user;
};

const loginUser = async (
  payload: { email: string; password: string },
  meta: { userAgent?: string; ipAddress?: string },
) => {
  const user = await prisma.user.findUnique({ where: { email: payload.email } });
  if (!user || !user.isActive) {
    throw new AppError(401, 'Invalid email or password');
  }

  const isPasswordValid = await bcrypt.compare(payload.password, user.password);
  if (!isPasswordValid) {
    throw new AppError(401, 'Invalid email or password');
  }

  // 1. Clean up expired sessions for this user
  await prisma.session.deleteMany({
    where: {
      userId: user.id,
      expiresAt: { lt: new Date() },
    },
  });

  // 2. Enforce MAX 3 devices rule:
  // If user already has 3 or more active sessions, remove the oldest session(s)
  const activeSessions = await prisma.session.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: 'asc' },
  });

  if (activeSessions.length >= MAX_ACTIVE_DEVICES) {
    const excessCount = activeSessions.length - MAX_ACTIVE_DEVICES + 1;
    const oldestSessions = activeSessions.slice(0, excessCount);
    await prisma.session.deleteMany({
      where: { id: { in: oldestSessions.map((s) => s.id) } },
    });
  }

  // 3. Create new session (30-day expiration)
  const sessionExpiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);

  const newSession = await prisma.session.create({
    data: {
      userId: user.id,
      refreshToken: '', // placeholder, updated immediately below
      userAgent: meta.userAgent,
      ipAddress: meta.ipAddress,
      expiresAt: sessionExpiresAt,
    },
  });

  // 4. Generate tokens containing both userId and sessionId
  const refreshToken = jwt.sign(
    { id: user.id, sessionId: newSession.id, email: user.email, role: user.role },
    config.jwt_refresh_secret,
    { expiresIn: config.jwt_refresh_expires_in as jwt.SignOptions['expiresIn'] },
  );

  await prisma.session.update({
    where: { id: newSession.id },
    data: { refreshToken },
  });

  const accessToken = jwt.sign(
    { id: user.id, sessionId: newSession.id, email: user.email, role: user.role },
    config.jwt_secret,
    { expiresIn: config.jwt_expires_in as jwt.SignOptions['expiresIn'] },
  );

  return {
    accessToken,
    refreshToken,
    sessionId: newSession.id,
    user: { id: user.id, name: user.name, email: user.email, role: user.role },
  };
};

const refreshToken = async (token: string) => {
  let decoded: jwt.JwtPayload;
  try {
    decoded = jwt.verify(token, config.jwt_refresh_secret) as jwt.JwtPayload;
  } catch (_err) {
    throw new AppError(401, 'Unauthorized: Invalid or expired refresh token');
  }

  // Verify that this session exists in DB and is not expired
  const session = await prisma.session.findUnique({
    where: { refreshToken: token },
    include: { user: true },
  });

  // Verify that this session exists in DB and is not expired.
  // `session.user` can be null if the user was deleted out from under the
  // session (cascade normally removes it, but guard defensively) — return 401
  // instead of throwing a TypeError that becomes a 500.
  if (!session || session.expiresAt < new Date() || !session.user || !session.user.isActive) {
    throw new AppError(401, 'Unauthorized: Session has expired or was revoked');
  }

  // Issue fresh access token with the existing sessionId
  const accessToken = jwt.sign(
    { id: session.user.id, sessionId: session.id, email: session.user.email, role: session.user.role },
    config.jwt_secret,
    { expiresIn: config.jwt_expires_in as jwt.SignOptions['expiresIn'] },
  );

  return { accessToken };
};

const logoutUser = async (identifiers: { token?: string; sessionId?: string }) => {
  if (identifiers.sessionId) {
    await prisma.session.deleteMany({ where: { id: identifiers.sessionId } });
  } else if (identifiers.token) {
    await prisma.session.deleteMany({ where: { refreshToken: identifiers.token } });
  }
};

const logoutAllDevices = async (userId: string) => {
  await prisma.session.deleteMany({ where: { userId } });
};

const revokeSession = async (userId: string, sessionId: string) => {
  const session = await prisma.session.findFirst({
    where: { id: sessionId, userId },
  });
  if (!session) {
    throw new AppError(404, 'Session not found or does not belong to you');
  }
  await prisma.session.delete({ where: { id: sessionId } });
};

const getActiveSessions = async (userId: string) => {
  return prisma.session.findMany({
    where: {
      userId,
      expiresAt: { gte: new Date() },
    },
    select: {
      id: true,
      userAgent: true,
      ipAddress: true,
      createdAt: true,
      expiresAt: true,
    },
    orderBy: { createdAt: 'desc' },
  });
};

export const AuthService = {
  registerUser,
  loginUser,
  refreshToken,
  logoutUser,
  logoutAllDevices,
  revokeSession,
  getActiveSessions,
};
