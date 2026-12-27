/**
 * Prisma implementation of progress reporting persistence: attempt history joined with
 * activities and sessions, educator observation notes (idempotent via clientId),
 * and reward totals aligned to the exact same attempt date-window semantics.
 */
import { Prisma } from '@prisma/client';
import { prisma } from '../database_adapter/index.js';
import type {
  ActivityType,
  AssistanceLevel,
  AttemptStatus,
  AuditLog,
  CreateEducatorNoteInput,
  DifficultyLevel,
  EducatorNote,
  ObservationCategory,
  RewardSummary,
} from '@shared/models/index.js';
import { getUnlockedStickers } from '@shared/models/stickerCatalog.js';
import { composeObservationText, parseObservationText } from '@shared/utils/reportingMetrics.js';
import { ForbiddenError } from '@infra/error_handling/index.js';
import { fieldEncryption } from '@infra/security/encryption.js';
import type {
  IProgressRepository,
  OverviewAttemptRow,
  ReportAttemptRow,
  ReportDateWindow,
} from './index.js';

const noteInclude = { educator: { select: { fullName: true } } } as const;

function mapNote(row: {
  id: string;
  clientId?: string | null;
  attemptId: string;
  studentId: string;
  educatorId: string;
  assistanceLevel: string;
  text: string;
  createdAt: Date;
  educator?: { fullName: string } | null;
}): EducatorNote {
  const decrypted = fieldEncryption.decrypt(row.text);
  const parsed = parseObservationText(decrypted);
  return {
    id: row.id,
    clientId: row.clientId ?? undefined,
    attemptId: row.attemptId,
    studentId: row.studentId,
    educatorId: row.educatorId,
    educatorName: row.educator?.fullName,
    assistanceLevel: row.assistanceLevel as AssistanceLevel,
    category: parsed.category,
    text: parsed.text,
    createdAt: row.createdAt.toISOString(),
  };
}

function normalizeWindow(window?: Date | ReportDateWindow): ReportDateWindow | undefined {
  if (!window) return undefined;
  if (window instanceof Date) return { start: window };
  if (!window.start && !window.end) return undefined;
  return window;
}

function buildStartedAtFilter(window?: Date | ReportDateWindow): Prisma.DateTimeFilter | undefined {
  const w = normalizeWindow(window);
  if (!w) return undefined;
  return {
    ...(w.start ? { gte: w.start } : {}),
    ...(w.end ? { lt: w.end } : {}),
  };
}

function assertReplayOwnership(
  existing: { attemptId: string; studentId: string; educatorId: string },
  expected: { attemptId: string; studentId: string; educatorId: string },
): void {
  if (
    existing.attemptId !== expected.attemptId ||
    existing.studentId !== expected.studentId ||
    existing.educatorId !== expected.educatorId
  ) {
    throw new ForbiddenError('Observation clientId belongs to a different attempt or educator.');
  }
}

export class PrismaProgressRepository implements IProgressRepository {
  async addEducatorNote(
    studentId: string,
    educatorId: string,
    input: CreateEducatorNoteInput,
    auditEntry?: Omit<AuditLog, 'id' | 'createdAt'>,
  ): Promise<{ note: EducatorNote; duplicate: boolean }> {
    const cleanClientId = input.clientId?.trim() || undefined;
    if (cleanClientId) {
      const existing = await prisma.educatorNote.findUnique({
        where: { clientId: cleanClientId },
        include: noteInclude,
      });
      if (existing) {
        assertReplayOwnership(existing, {
          attemptId: input.attemptId,
          studentId,
          educatorId,
        });
        return { note: mapNote(existing), duplicate: true };
      }
    }

    try {
      const row = await prisma.$transaction(async (tx) => {
        const created = await tx.educatorNote.create({
          data: {
            clientId: cleanClientId ?? null,
            attemptId: input.attemptId,
            studentId,
            educatorId,
            assistanceLevel: input.assistanceLevel,
            text: fieldEncryption.encrypt(composeObservationText(input.text, input.category)),
          },
          include: noteInclude,
        });
        if (auditEntry) {
          await tx.auditLog.create({
            data: {
              userId: auditEntry.userId,
              action: auditEntry.action,
              resource: auditEntry.resource,
              details: auditEntry.details,
            },
          });
        }
        return created;
      });
      return { note: mapNote(row), duplicate: false };
    } catch (err) {
      if (
        cleanClientId &&
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === 'P2002'
      ) {
        const existing = await prisma.educatorNote.findUnique({
          where: { clientId: cleanClientId },
          include: noteInclude,
        });
        if (existing) {
          assertReplayOwnership(existing, {
            attemptId: input.attemptId,
            studentId,
            educatorId,
          });
          return { note: mapNote(existing), duplicate: true };
        }
      }
      throw err;
    }
  }

  async listNotesByAttempt(attemptId: string): Promise<EducatorNote[]> {
    const rows = await prisma.educatorNote.findMany({
      where: { attemptId },
      include: noteInclude,
      orderBy: { createdAt: 'asc' },
    });
    return rows.map(mapNote);
  }

  async findNoteById(noteId: string): Promise<EducatorNote | null> {
    const row = await prisma.educatorNote.findUnique({
      where: { id: noteId },
      include: noteInclude,
    });
    return row ? mapNote(row) : null;
  }

  async findNoteByClientId(clientId: string): Promise<EducatorNote | null> {
    const row = await prisma.educatorNote.findUnique({
      where: { clientId },
      include: noteInclude,
    });
    return row ? mapNote(row) : null;
  }

  async deleteNote(noteId: string): Promise<void> {
    await prisma.educatorNote.delete({ where: { id: noteId } });
  }

  async updateEducatorNote(
    noteId: string,
    input: { assistanceLevel?: AssistanceLevel; category?: ObservationCategory; text?: string },
  ): Promise<EducatorNote> {
    let nextEncryptedText: string | undefined;
    if (input.text !== undefined || input.category !== undefined) {
      let baseText = input.text;
      let baseCategory = input.category;
      if (baseText === undefined) {
        const current = await this.findNoteById(noteId);
        baseText = current?.text ?? '';
      }
      if (baseCategory === undefined) {
        const current = await this.findNoteById(noteId);
        baseCategory = current?.category;
      }
      nextEncryptedText = fieldEncryption.encrypt(composeObservationText(baseText, baseCategory));
    }

    const row = await prisma.educatorNote.update({
      where: { id: noteId },
      data: {
        ...(input.assistanceLevel ? { assistanceLevel: input.assistanceLevel } : {}),
        ...(nextEncryptedText !== undefined ? { text: nextEncryptedText } : {}),
      },
      include: noteInclude,
    });
    return mapNote(row);
  }

  async findAttemptOwner(attemptId: string): Promise<{ id: string; studentId: string } | null> {
    return prisma.attempt.findUnique({
      where: { id: attemptId },
      select: { id: true, studentId: true },
    });
  }

  async listReportAttempts(
    studentId: string,
    window?: Date | ReportDateWindow,
  ): Promise<ReportAttemptRow[]> {
    const startedAt = buildStartedAtFilter(window);
    const rows = await prisma.attempt.findMany({
      where: {
        studentId,
        status: { in: ['COMPLETED', 'INCOMPLETE'] },
        ...(startedAt ? { startedAt } : {}),
      },
      include: {
        activity: {
          select: { code: true, title: true, type: true, skillCategory: true, subject: true },
        },
        session: { select: { startedAt: true, endedAt: true } },
        educatorNotes: { include: noteInclude, orderBy: { createdAt: 'asc' } },
        responses: {
          select: {
            isCorrect: true,
            retryCount: true,
            assistanceType: true,
            hintUsed: true,
          },
        },
      },
      orderBy: { startedAt: 'desc' },
    });

    return rows.map((row) => {
      const totalResponses = row.responses.length;
      let knownAssistanceResponses = 0;
      let independentResponses = 0;
      let hintAssistedResponses = 0;
      let visualPromptResponses = 0;
      let verbalPromptResponses = 0;
      let gestureAssistanceResponses = 0;
      let physicalAssistanceResponses = 0;
      let guidedResponses = 0;
      let retryResponses = 0;

      for (const resp of row.responses) {
        if (resp.retryCount > 0) retryResponses += 1;
        const rawType = resp.assistanceType?.trim();
        if (rawType === 'INDEPENDENT' && !resp.hintUsed && resp.retryCount === 0) {
          knownAssistanceResponses += 1;
          independentResponses += 1;
        } else if (rawType === 'VERBAL_PROMPT') {
          knownAssistanceResponses += 1;
          verbalPromptResponses += 1;
          hintAssistedResponses += 1;
        } else if (rawType === 'GESTURE_ASSISTANCE') {
          knownAssistanceResponses += 1;
          gestureAssistanceResponses += 1;
          guidedResponses += 1;
        } else if (rawType === 'PHYSICAL_ASSISTANCE' || rawType === 'FULL_ASSISTANCE') {
          knownAssistanceResponses += 1;
          physicalAssistanceResponses += 1;
          guidedResponses += 1;
        } else if (
          rawType === 'HINT_ASSISTED' ||
          rawType === 'VISUAL_PROMPT' ||
          resp.hintUsed ||
          resp.retryCount === 1
        ) {
          knownAssistanceResponses += 1;
          visualPromptResponses += 1;
          hintAssistedResponses += 1;
        } else if (rawType === 'GUIDED' || resp.retryCount >= 2 || rawType === 'INDEPENDENT') {
          knownAssistanceResponses += 1;
          if (rawType === 'INDEPENDENT') {
            independentResponses += 1;
          } else {
            guidedResponses += 1;
          }
        }
      }

      const expectedQuestions = Math.max(row.totalQuestions, totalResponses);
      const missingAssistanceResponses = Math.max(0, expectedQuestions - knownAssistanceResponses);

      return {
        id: row.id,
        sessionId: row.sessionId ?? undefined,
        sessionStartedAt: row.session?.startedAt.toISOString(),
        sessionEndedAt: row.session?.endedAt?.toISOString(),
        studentId: row.studentId,
        activityId: row.activityId,
        activityCode: row.activity.code,
        activityTitle: row.activity.title,
        activityType: row.activity.type as ActivityType,
        skillCategory: row.activity.skillCategory ?? undefined,
        subject: row.activity.subject ?? undefined,
        difficulty: row.difficulty as DifficultyLevel,
        status: row.status as AttemptStatus,
        accuracy: row.accuracy,
        correctCount: row.correctCount,
        totalQuestions: row.totalQuestions,
        retries: row.retries,
        startedAt: row.startedAt.toISOString(),
        completedAt: row.completedAt?.toISOString(),
        educatorNotes: row.educatorNotes.map(mapNote),
        responsesSummary:
          expectedQuestions > 0
            ? {
                totalResponses,
                knownAssistanceResponses,
                missingAssistanceResponses,
                independentResponses,
                hintAssistedResponses,
                visualPromptResponses,
                verbalPromptResponses,
                gestureAssistanceResponses,
                physicalAssistanceResponses,
                guidedResponses,
                retryResponses,
              }
            : undefined,
      };
    });
  }

  async listOverviewAttempts(
    studentIds: string[],
    window?: Date | ReportDateWindow,
  ): Promise<OverviewAttemptRow[]> {
    if (studentIds.length === 0) return [];
    const startedAt = buildStartedAtFilter(window);
    const rows = await prisma.attempt.findMany({
      where: {
        studentId: { in: studentIds },
        status: { in: ['COMPLETED', 'INCOMPLETE'] },
        ...(startedAt ? { startedAt } : {}),
      },
      select: {
        id: true,
        sessionId: true,
        studentId: true,
        status: true,
        accuracy: true,
        correctCount: true,
        totalQuestions: true,
        startedAt: true,
        completedAt: true,
        educatorNotes: {
          select: { createdAt: true },
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
        _count: { select: { educatorNotes: true } },
      },
      orderBy: { startedAt: 'desc' },
    });
    return rows.map((row) => ({
      id: row.id,
      sessionId: row.sessionId ?? undefined,
      studentId: row.studentId,
      status: row.status as AttemptStatus,
      accuracy: row.accuracy,
      correctCount: row.correctCount,
      totalQuestions: row.totalQuestions,
      startedAt: row.startedAt.toISOString(),
      completedAt: row.completedAt?.toISOString(),
      notesCount: row._count.educatorNotes,
      lastNoteAt: row.educatorNotes[0]?.createdAt.toISOString(),
    }));
  }

  /**
   * Computes reward totals aligned to the exact same attempt `startedAt` window used
   * by progress reports, preventing offline-sync timestamp drift from splitting an
   * attempt and its earned rewards across different periods.
   */
  async getRewardSummary(
    studentId: string,
    window?: Date | ReportDateWindow,
  ): Promise<RewardSummary> {
    const startedAt = buildStartedAtFilter(window);
    const rows = await prisma.rewardTransaction.findMany({
      where: {
        studentId,
        ...(startedAt ? { attempt: { startedAt } } : {}),
      },
      select: { rewardType: true, amount: true, badgeCode: true, status: true },
    });
    const badges = new Set<string>();
    let totalStars = 0;
    let totalPoints = 0;
    let hasProvisionalRewards = false;
    for (const row of rows) {
      if (row.status === 'PROVISIONAL') hasProvisionalRewards = true;
      if (row.rewardType === 'STAR') totalStars += row.amount;
      else if (row.rewardType === 'POINT') totalPoints += row.amount;
      else if (row.rewardType === 'BADGE' && row.badgeCode) badges.add(row.badgeCode);
    }

    // Derive cumulative milestone stickers from total stars ONLY for all-time summaries.
    // Bounded period / weekly reports reflect only BADGE transactions actually unlocked in that window.
    if (!startedAt) {
      for (const sticker of getUnlockedStickers(totalStars)) {
        badges.add(sticker.code);
      }
    }

    return {
      studentId,
      totalStars,
      totalPoints,
      badges: Array.from(badges),
      hasProvisionalRewards,
    };
  }
}
