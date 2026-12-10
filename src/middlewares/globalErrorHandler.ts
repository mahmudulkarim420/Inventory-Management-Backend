import { ErrorRequestHandler } from 'express';
import { ZodError } from 'zod';
import { Prisma } from '@prisma/client';
import jwt from 'jsonwebtoken';
import config from '../config/index.js';
import AppError from '../utils/AppError.js';

const globalErrorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  let statusCode: number = 500;
  let message: string = 'Internal Server Error';
  let errorSources: Array<{ path: string; message: string }> | null = null;

  if (err instanceof AppError) {
    statusCode = err.statusCode;
    message = err.message;
  } else if (err instanceof ZodError) {
    statusCode = 400;
    message = 'Validation Error';
    errorSources = err.issues.map((issue) => ({
      path: issue.path.join('.'),
      message: issue.message,
    }));
  } else if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === 'P2002') {
      statusCode = 409;
      const target = Array.isArray(err.meta?.target)
        ? (err.meta?.target as string[]).join(', ')
        : String(err.meta?.target || 'field');
      message = `Duplicate value already exists for: ${target}`;
    } else if (err.code === 'P2025') {
      statusCode = 404;
      message = (err.meta?.cause as string) || 'Record not found';
    } else if (err.code === 'P2003') {
      statusCode = 400;
      message = `Foreign key constraint failed on field: ${String(err.meta?.field_name || 'relation')}`;
    } else {
      statusCode = 400;
      message = err.message;
    }
  } else if (err instanceof Prisma.PrismaClientValidationError) {
    statusCode = 400;
    message = 'Prisma schema validation error: check your request payload';
  } else if (err instanceof jwt.TokenExpiredError) {
    statusCode = 401;
    message = 'Unauthorized: Token has expired';
  } else if (err instanceof jwt.JsonWebTokenError) {
    statusCode = 401;
    message = 'Unauthorized: Invalid token';
  } else if (err instanceof SyntaxError && 'status' in err && (err as { status?: number }).status === 400) {
    statusCode = 400;
    message = 'Malformed JSON in request body';
  } else if (err instanceof Error) {
    message = config.node_env === 'development' ? err.message : 'Internal Server Error';
  }

  res.status(statusCode).json({
    success: false,
    message,
    errorSources: errorSources ?? undefined,
    stack: config.node_env === 'development' ? err.stack : undefined,
  });
};

export default globalErrorHandler;
