import compression from 'compression';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { type Express, type Request, type Response } from 'express';
import helmet from 'helmet';
import morgan from 'morgan';
import { StatusCodes } from 'http-status-codes';
import router from './routes/index.js';
import config from './config/index.js';
import { globalErrorHandler, apiLimiter } from './middlewares/index.js';

const app: Express = express();

// Trust Render's reverse proxy (required for accurate req.ip and express-rate-limit)
app.set('trust proxy', 1);

// Security headers & response compression
app.use(helmet());
app.use(compression());

// CORS configuration (strict whitelist when CORS_ORIGIN is configured)
app.use(
  cors({
    origin: (origin, callback) => {
      if (config.cors_origin === true || !origin) {
        return callback(null, true);
      }
      if (Array.isArray(config.cors_origin) && config.cors_origin.includes(origin)) {
        return callback(null, true);
      }
      return callback(new Error(`CORS policy: Origin ${origin} is not allowed`));
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'Idempotency-Key'],
  }),
);

// Logging
app.use(morgan(config.node_env === 'production' ? 'combined' : 'dev'));

// Body parsing (supports bulk purchase payloads up to 5mb)
app.use(express.json({ limit: '5mb' }));
app.use(express.urlencoded({ extended: true, limit: '5mb' }));

// Cookie parsing
app.use(cookieParser());

// Apply global rate limiting to all API routes
app.use('/api', apiLimiter);

// Base health & status routes
app.get('/', (_req: Request, res: Response) => {
  res.status(StatusCodes.OK).json({
    success: true,
    message: 'Inventory Management Backend API is running',
    timestamp: new Date().toISOString(),
  });
});

app.get('/health', (_req: Request, res: Response) => {
  res.status(StatusCodes.OK).json({
    status: 'healthy',
    uptime: process.uptime(),
    timestamp: new Date().toISOString(),
  });
});

// Modular Application Routes
app.use('/api/v1', router);

// 404 Handler
app.use((req: Request, res: Response) => {
  res.status(StatusCodes.NOT_FOUND).json({
    success: false,
    message: `Route not found: ${req.method} ${req.originalUrl}`,
  });
});

// Global Error Handler
app.use(globalErrorHandler);

export default app;
