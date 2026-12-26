/**
 * server/src/data/database_adapter
 * Responsibility: Provides the PrismaClient singleton (cached across hot reloads and
 * warm serverless invocations) for PostgreSQL (Supabase) and local dev/test.
 */
import { PrismaClient } from '@prisma/client';

const globalForPrisma = globalThis as unknown as {
  __mindsparkPrisma?: PrismaClient;
};

export const prisma: PrismaClient =
  globalForPrisma.__mindsparkPrisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
  });

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.__mindsparkPrisma = prisma;
} else {
  // Reuse the same PrismaClient instance across warm Vercel serverless invocations.
  globalForPrisma.__mindsparkPrisma = prisma;
}
