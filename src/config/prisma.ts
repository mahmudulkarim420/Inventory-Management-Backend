import net from 'node:net';
import pg from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@prisma/client';
import dotenv from 'dotenv';

dotenv.config();

// Increase Node's Happy Eyeballs (autoSelectFamily) per-attempt timeout from 250ms to 5s
// so cross-region / cold-start connections to NeonDB don't fail with AggregateError [ETIMEDOUT]
net.setDefaultAutoSelectFamilyAttemptTimeout(5000);

const connectionString = process.env.DATABASE_URL;

export const pool = new pg.Pool({
  connectionString,
  max: 10,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 15_000,
});

// Prevent unhandled 'error' events from crashing Node when Neon closes idle connections
pool.on('error', (err) => {
  console.error('[PostgreSQL Pool] Unexpected idle client error:', err.message);
});

const adapter = new PrismaPg(pool);

export const prisma = new PrismaClient({ adapter });

export async function disconnectPrisma(): Promise<void> {
  await prisma.$disconnect();
  await pool.end();
}

export default prisma;
