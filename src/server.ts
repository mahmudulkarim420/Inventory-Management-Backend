import http from 'node:http';
import app from './app.js';
import config from './config/index.js';
import { prisma, disconnectPrisma } from './config/prisma.js';

const PORT = config.port;
const server = http.createServer(app);

async function startServer(): Promise<void> {
  try {
    // Verify database connection
    await prisma.$queryRaw`SELECT 1`;
    console.log('✅ PostgreSQL database connected successfully via Prisma');

    server.listen(PORT, '0.0.0.0', () => {
      console.log(`🚀 Server is listening on http://0.0.0.0:${PORT}`);
      console.log(`📡 Environment: ${config.node_env}`);
    });
  } catch (error) {
    console.error('❌ Failed to connect to the database:', error);
    process.exit(1);
  }
}

function shutdown(signal: string): void {
  console.info(`\n[Server] Received ${signal}. Shutting down gracefully...`);

  server.close(async (err) => {
    if (err) {
      console.error('[Server] Error while closing HTTP server:', err);
    }
    try {
      await disconnectPrisma();
      console.info('[Server] Database connection closed cleanly.');
      process.exit(0);
    } catch (dbErr) {
      console.error('[Server] Error disconnecting database:', dbErr);
      process.exit(1);
    }
  });

  // Force shutdown if taking longer than 10s
  setTimeout(() => {
    console.error('[Server] Forced shutdown due to timeout.');
    process.exit(1);
  }, 10_000).unref();
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

void startServer();
