import { prisma } from './index.js';
import { PREDEFINED_ACTIVITIES } from './predefined/predefinedActivities.js';

let syncPromise: Promise<void> | null = null;
let syncCompleted = false;

/**
 * Idempotently ensures all predefined activities exist in the database without
 * overwriting customized titles, descriptions, or question payloads.
 */
export async function ensurePredefinedActivitiesSeeded(): Promise<void> {
  if (syncCompleted) return;
  if (typeof prisma.activity?.findMany !== 'function') return;

  if (!syncPromise) {
    syncPromise = (async () => {
      try {
        const existingRows = await prisma.activity.findMany({
          select: {
            id: true,
            code: true,
            learningStage: true,
            progressionJson: true,
          },
        });
        const existingByCode = new Map(existingRows.map((row) => [row.code, row]));

        for (const act of PREDEFINED_ACTIVITIES) {
          const progressionJson = JSON.stringify({
            progressionLevels: act.progressionLevels,
            questionsByProgression: act.questionsByProgression,
          });
          const existing = existingByCode.get(act.code);
          if (!existing) {
            await prisma.activity
              .create({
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
              })
              .catch(() => {
                // Ignore unique conflict from concurrent startup calls
              });
          } else if (!existing.learningStage || !existing.progressionJson) {
            await prisma.activity
              .update({
                where: { id: existing.id },
                data: {
                  recommendedTier: act.recommendedTier,
                  learningStage: existing.learningStage ?? act.learningStage,
                  ageRange: act.ageRange,
                  subject: act.subject,
                  skillCategory: act.skillCategory,
                  learningObjectivesJson: JSON.stringify(act.learningObjectives),
                  coverImageUrl: act.coverImageUrl,
                  progressionJson: existing.progressionJson ?? progressionJson,
                },
              })
              .catch(() => {
                // Non-fatal metadata backfill
              });
          }
        }
        syncCompleted = true;
      } catch {
        // Leave syncCompleted = false so next request can retry if DB was warming up
      } finally {
        syncPromise = null;
      }
    })();
  }

  await syncPromise;
}
