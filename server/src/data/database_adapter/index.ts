/**
 * server/src/data/database_adapter
 * Responsibility: Provides the PrismaClient singleton and transaction helpers
 * for SQLite (local dev) and PostgreSQL (production).
 */
import { PrismaClient } from '@prisma/client';

export const prisma = new PrismaClient();
