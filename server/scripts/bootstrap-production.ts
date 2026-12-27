/**
 * Production-safe database bootstrap for MindSpark.
 *
 * Unlike `prisma/seed.ts` (development/test demo data only), this script:
 * 1. NEVER creates fixed-password demo accounts (`admin123`, `educator123`, `123456`).
 * 2. NEVER creates synthetic learners or fabricated attempt history.
 * 3. Idempotently ensures the 6 predefined PPDK learning activities exist (without overwriting
 *    activities that already exist in production).
 * 4. Creates the initial Centre Administrator ONLY from operator-supplied environment variables:
 *      BOOTSTRAP_ADMIN_EMAIL     (required when no active APPROVED ADMIN exists yet)
 *      BOOTSTRAP_ADMIN_PASSWORD  (required when creating admin; >= 12 chars, non-default)
 *      BOOTSTRAP_ADMIN_NAME      (optional; defaults to "PPDK Centre Administrator")
 */
import bcrypt from 'bcrypt';
import { PrismaClient } from '@prisma/client';
import { CURRENT_PRIVACY_VERSION, CURRENT_TERMS_VERSION } from '../src/shared/models/user.model.js';
import { PREDEFINED_ACTIVITIES } from '../prisma/predefinedActivities.js';
import { ensurePlatformCatalogs } from '../prisma/catalogDefaults.js';

const DISALLOWED_PASSWORDS = new Set([
  'admin123',
  'educator123',
  '123456',
  '123456789012',
  'password',
  'password123',
  'changeme1234',
]);

async function main() {
  const targetUrl = process.env.DIRECT_URL || process.env.DATABASE_URL;
  if (
    !targetUrl ||
    (!targetUrl.startsWith('postgres://') && !targetUrl.startsWith('postgresql://'))
  ) {
    throw new Error(
      'Set DATABASE_URL (or DIRECT_URL) to your PostgreSQL connection string before running production bootstrap.',
    );
  }

  const prisma = new PrismaClient({
    datasources: { db: { url: targetUrl } },
  });

  try {
    // 1. Seed predefined activities without mutating existing production activity titles/questions;
    // fill missing inclusive stage/progression metadata only when unset.
    let insertedActivities = 0;
    for (const act of PREDEFINED_ACTIVITIES) {
      const progressionJson = JSON.stringify({
        progressionLevels: act.progressionLevels,
        questionsByProgression: act.questionsByProgression,
      });
      const existing = await prisma.activity.findUnique({ where: { code: act.code } });
      if (!existing) {
        await prisma.activity.create({
          data: {
            code: act.code,
            title: act.title,
            description: act.description,
            type: act.type,
            supportedDifficulties: JSON.stringify(act.supportedDifficulties),
            estimatedMinutes: act.estimatedMinutes,
            questionsJson: JSON.stringify(act.questionsByDifficulty),
            recommendedTier: act.recommendedTier,
            learningStage: act.learningStage,
            ageRange: act.ageRange,
            subject: act.subject,
            skillCategory: act.skillCategory,
            learningObjectivesJson: JSON.stringify(act.learningObjectives),
            coverImageUrl: act.coverImageUrl,
            progressionJson,
            isActive: true,
          },
        });
        insertedActivities += 1;
      } else if (!existing.learningStage || !existing.progressionJson) {
        await prisma.activity.update({
          where: { id: existing.id },
          data: {
            recommendedTier: existing.recommendedTier ?? act.recommendedTier,
            learningStage: existing.learningStage ?? act.learningStage,
            ageRange: existing.ageRange ?? act.ageRange,
            subject: existing.subject ?? act.subject,
            skillCategory: existing.skillCategory ?? act.skillCategory,
            learningObjectivesJson:
              existing.learningObjectivesJson ?? JSON.stringify(act.learningObjectives),
            coverImageUrl: existing.coverImageUrl ?? act.coverImageUrl,
            progressionJson: existing.progressionJson ?? progressionJson,
          },
        });
      }
    }

    // 1b. Idempotently ensure DB-backed non-demo catalogs exist
    await ensurePlatformCatalogs(prisma);

    // 2. Ensure at least one active APPROVED ADMIN exists using operator-supplied credentials
    const existingAdminCount = await prisma.user.count({
      where: { role: 'ADMIN', approvalStatus: 'APPROVED', isActive: true },
    });

    const rawEmail = process.env.BOOTSTRAP_ADMIN_EMAIL?.trim() ?? '';
    const rawPassword = process.env.BOOTSTRAP_ADMIN_PASSWORD ?? '';
    const rawName = process.env.BOOTSTRAP_ADMIN_NAME?.trim() || 'PPDK Centre Administrator';

    let adminAction = 'skipped (active admin already exists)';

    if (existingAdminCount === 0 || (rawEmail && rawPassword)) {
      if (!rawEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail)) {
        throw new Error(
          'No active APPROVED administrator exists. Provide a valid BOOTSTRAP_ADMIN_EMAIL and strong BOOTSTRAP_ADMIN_PASSWORD (>= 12 chars) in environment variables.',
        );
      }
      if (rawPassword.length < 12 || DISALLOWED_PASSWORDS.has(rawPassword.toLowerCase())) {
        throw new Error(
          'BOOTSTRAP_ADMIN_PASSWORD must be at least 12 characters long and must not be a known default or weak password.',
        );
      }

      const normalizedEmail = rawEmail.toLowerCase();
      const existingUser = await prisma.user.findUnique({ where: { email: normalizedEmail } });

      if (existingUser) {
        if (existingUser.role !== 'ADMIN' || !existingUser.isActive) {
          throw new Error(
            `Account ${normalizedEmail} already exists with role=${existingUser.role}, isActive=${existingUser.isActive}. Refusing to overwrite automatically.`,
          );
        }
        adminAction = `verified existing admin (${normalizedEmail})`;
      } else {
        const passwordHash = await bcrypt.hash(rawPassword, 12);
        const created = await prisma.user.create({
          data: {
            username: normalizedEmail,
            email: normalizedEmail,
            fullName: rawName,
            passwordHash,
            role: 'ADMIN',
            approvalStatus: 'APPROVED',
            isActive: true,
            termsAcceptedVersion: CURRENT_TERMS_VERSION,
            privacyAcceptedVersion: CURRENT_PRIVACY_VERSION,
            legalAcceptedAt: new Date(),
          },
        });

        await prisma.auditLog.create({
          data: {
            userId: created.id,
            action: 'BOOTSTRAP_PRODUCTION',
            resource: `USER:${created.id}`,
            details: `Bootstrapped initial production administrator (${normalizedEmail}) and verified ${PREDEFINED_ACTIVITIES.length} predefined activities.`,
          },
        });
        adminAction = `created initial admin (${normalizedEmail})`;
      }
    }

    console.log('[bootstrap:prod] Completed cleanly:', {
      predefinedActivitiesTotal: PREDEFINED_ACTIVITIES.length,
      insertedActivities,
      adminAction,
    });
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error('[bootstrap:prod] Error:', err instanceof Error ? err.message : err);
  process.exit(1);
});
