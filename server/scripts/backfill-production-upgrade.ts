/**
 * Additive data backfill & reconciliation script for the MindSpark Production Upgrade.
 *
 * Usage:
 *   npx tsx scripts/backfill-production-upgrade.ts --dry-run
 *   npx tsx scripts/backfill-production-upgrade.ts
 *
 * Guarantees:
 * - Never deletes or overwrites non-null sensoryConfigJson or explicitly overridden tiers.
 * - Derives developmentalTier from legacy Student.ageGroup when not yet overridden.
 * - Backfills Preference.sensoryConfigJson (schemaVersion 1) from legacy boolean preferences.
 * - Backfills Response.assistanceType from historical retryCount.
 * - Ensures DB-backed catalogs (SchoolSetting, Curriculum, RewardCatalog, HomePractice).
 * - Reports before/after row counts and integrity reconciliation checks.
 */
import { PrismaClient } from '@prisma/client';
import {
  buildDefaultSensoryConfigFromLegacy,
  deriveSuggestedTier,
} from '../src/shared/models/sensory.model.js';
import { deriveAssistanceClassification } from '../src/shared/models/telemetry.model.js';
import { ensurePlatformCatalogs } from '../prisma/catalogDefaults.js';

async function main() {
  const dryRun = process.argv.includes('--dry-run');
  const prisma = new PrismaClient();

  try {
    const [studentCountBefore, prefCountBefore, responseCountBefore, attemptCountBefore] =
      await Promise.all([
        prisma.student.count(),
        prisma.preference.count(),
        prisma.response.count(),
        prisma.attempt.count(),
      ]);

    const students = await prisma.student.findMany({
      include: { preferences: true },
    });

    let studentsNeedingTierBackfill = 0;
    let prefsNeedingSensoryBackfill = 0;

    for (const stu of students) {
      const suggested = deriveSuggestedTier(stu.ageGroup);
      if (!stu.tierOverridden && stu.developmentalTier !== suggested) {
        studentsNeedingTierBackfill += 1;
        if (!dryRun) {
          // Conditional write protects against concurrent educator tier overrides (#19)
          await prisma.student.updateMany({
            where: {
              id: stu.id,
              tierOverridden: false,
              ageGroup: stu.ageGroup,
              developmentalTier: stu.developmentalTier,
            },
            data: { developmentalTier: suggested },
          });
        }
      }

      if (stu.preferences && !stu.preferences.sensoryConfigJson) {
        prefsNeedingSensoryBackfill += 1;
        const sensoryConfig = buildDefaultSensoryConfigFromLegacy({
          audioEnabled: stu.preferences.audioEnabled,
          animationEnabled: stu.preferences.animationEnabled,
          celebrationSoundEnabled: stu.preferences.celebrationSoundEnabled,
          visualHighContrast: stu.preferences.visualHighContrast,
        });
        if (!dryRun) {
          // Conditional write ensures we never overwrite a concurrently saved sensoryConfig (#19)
          await prisma.preference.updateMany({
            where: {
              id: stu.preferences.id,
              sensoryConfigJson: null,
              audioEnabled: stu.preferences.audioEnabled,
              animationEnabled: stu.preferences.animationEnabled,
              celebrationSoundEnabled: stu.preferences.celebrationSoundEnabled,
              visualHighContrast: stu.preferences.visualHighContrast,
            },
            data: {
              sensoryConfigJson: JSON.stringify(sensoryConfig),
              sensorySchemaVersion: 1,
            },
          });
        }
      }
    }

    const legacyResponses = await prisma.response.findMany({
      where: { assistanceType: 'INDEPENDENT', retryCount: { gt: 0 } },
      select: { id: true, retryCount: true, hintUsed: true },
    });

    let responsesUpdated = 0;
    for (const resp of legacyResponses) {
      const classified = deriveAssistanceClassification(resp.retryCount + 1, resp.hintUsed);
      if (classified !== 'INDEPENDENT') {
        responsesUpdated += 1;
        if (!dryRun) {
          await prisma.response.update({
            where: { id: resp.id },
            data: { assistanceType: classified },
          });
        }
      }
    }

    if (!dryRun) {
      await ensurePlatformCatalogs(prisma);
    }

    const [studentCountAfter, prefCountAfter, responseCountAfter, attemptCountAfter] =
      await Promise.all([
        prisma.student.count(),
        prisma.preference.count(),
        prisma.response.count(),
        prisma.attempt.count(),
      ]);

    const rowCountsMatch =
      studentCountBefore === studentCountAfter &&
      prefCountBefore === prefCountAfter &&
      responseCountBefore === responseCountAfter &&
      attemptCountBefore === attemptCountAfter;

    console.log(
      JSON.stringify(
        {
          mode: dryRun ? 'DRY_RUN' : 'APPLIED',
          reconciliation: {
            rowCountsMatch,
            students: { before: studentCountBefore, after: studentCountAfter },
            preferences: { before: prefCountBefore, after: prefCountAfter },
            responses: { before: responseCountBefore, after: responseCountAfter },
            attempts: { before: attemptCountBefore, after: attemptCountAfter },
          },
          backfillSummary: {
            studentsNeedingTierBackfill,
            prefsNeedingSensoryBackfill,
            responsesUpdated,
          },
        },
        null,
        2,
      ),
    );

    if (!rowCountsMatch) {
      throw new Error('Row count mismatch detected during backfill reconciliation.');
    }
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error('[backfill-production-upgrade] Failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});
