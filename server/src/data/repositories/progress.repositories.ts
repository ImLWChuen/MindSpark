/**
 * Prisma implementation of progress reporting persistence: attempt history joined with
 * activities and sessions, educator observation notes, and reward totals.
 */
import { prisma } from '../database_adapter/index.js';
import type {
  ActivityType,
  AssistanceLevel,
  AttemptStatus,
  CreateEducatorNoteInput,
  DifficultyLevel,
  EducatorNote,
  RewardSummary,
} from '@shared/models/index.js';
import type { IProgressRepository, OverviewAttemptRow, ReportAttemptRow } from './index.js';

const noteInclude = { educator: { select: { fullName: true } } } as const;

function mapNote(row: {
  id: string;
  attemptId: string;
  studentId: string;
  educatorId: string;
  assistanceLevel: string;
  text: string;
  createdAt: Date;
  educator?: { fullName: string } | null;
}): EducatorNote {
  return {
    id: row.id,
    attemptId: row.attemptId,
    studentId: row.studentId,
    educatorId: row.educatorId,
    educatorName: row.educator?.fullName,
    assistanceLevel: row.assistanceLevel as AssistanceLevel,
    text: row.text,
    createdAt: row.createdAt.toISOString(),
  };
}

export class PrismaProgressRepository implements IProgressRepository {
  async addEducatorNote(
    studentId: string,
    educatorId: string,
    input: CreateEducatorNoteInput,
  ): Promise<EducatorNote> {
    const row = await prisma.educatorNote.create({
      data: {
        attemptId: input.attemptId,
        studentId,
        educatorId,
        assistanceLevel: input.assistanceLevel,
        text: input.text,
      },
      include: noteInclude,
    });
    return mapNote(row);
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

  async deleteNote(noteId: string): Promise<void> {
    await prisma.educatorNote.delete({ where: { id: noteId } });
  }

  async findAttemptOwner(attemptId: string): Promise<{ id: string; studentId: string } | null> {
    return prisma.attempt.findUnique({
      where: { id: attemptId },
      select: { id: true, studentId: true },
    });
  }

  async listReportAttempts(studentId: string, since?: Date): Promise<ReportAttemptRow[]> {
    const rows = await prisma.attempt.findMany({
      where: {
        studentId,
        status: { in: ['COMPLETED', 'INCOMPLETE'] },
        ...(since ? { startedAt: { gte: since } } : {}),
      },
      include: {
        activity: { select: { code: true, title: true, type: true } },
        session: { select: { startedAt: true, endedAt: true } },
        educatorNotes: { include: noteInclude, orderBy: { createdAt: 'asc' } },
      },
      orderBy: { startedAt: 'desc' },
    });

    return rows.map((row) => ({
      id: row.id,
      sessionId: row.sessionId ?? undefined,
      sessionStartedAt: row.session?.startedAt.toISOString(),
      sessionEndedAt: row.session?.endedAt?.toISOString(),
      studentId: row.studentId,
      activityId: row.activityId,
      activityCode: row.activity.code,
      activityTitle: row.activity.title,
      activityType: row.activity.type as ActivityType,
      difficulty: row.difficulty as DifficultyLevel,
      status: row.status as AttemptStatus,
      accuracy: row.accuracy,
      correctCount: row.correctCount,
      totalQuestions: row.totalQuestions,
      retries: row.retries,
      startedAt: row.startedAt.toISOString(),
      completedAt: row.completedAt?.toISOString(),
      educatorNotes: row.educatorNotes.map(mapNote),
    }));
  }

  async listOverviewAttempts(studentIds: string[], since?: Date): Promise<OverviewAttemptRow[]> {
    if (studentIds.length === 0) return [];
    const rows = await prisma.attempt.findMany({
      where: {
        studentId: { in: studentIds },
        status: { in: ['COMPLETED', 'INCOMPLETE'] },
        ...(since ? { startedAt: { gte: since } } : {}),
      },
      select: {
        id: true,
        studentId: true,
        status: true,
        accuracy: true,
        startedAt: true,
        completedAt: true,
        _count: { select: { educatorNotes: true } },
      },
      orderBy: { startedAt: 'desc' },
    });
    return rows.map((row) => ({
      id: row.id,
      studentId: row.studentId,
      status: row.status as AttemptStatus,
      accuracy: row.accuracy,
      startedAt: row.startedAt.toISOString(),
      completedAt: row.completedAt?.toISOString(),
      notesCount: row._count.educatorNotes,
    }));
  }

  async getRewardSummary(studentId: string, since?: Date): Promise<RewardSummary> {
    const rows = await prisma.rewardTransaction.findMany({
      where: {
        studentId,
        ...(since ? { createdAt: { gte: since } } : {}),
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
    return {
      studentId,
      totalStars,
      totalPoints,
      badges: Array.from(badges),
      hasProvisionalRewards,
    };
  }
}
