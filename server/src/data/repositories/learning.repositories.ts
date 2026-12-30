/**
 * Prisma implementations for Session and Attempt persistence.
 */
import { Prisma } from '@prisma/client';
import { prisma } from '../database_adapter/index.js';
import type {
  AssignmentStatus,
  AssistanceClassification,
  Attempt,
  AttemptStatus,
  DifficultyLevel,
  Response,
  Session,
  SubmitAttemptInput,
  SyncState,
} from '@shared/models/index.js';
import { deriveAssistanceClassification } from '@shared/models/index.js';
import type { IAttemptRepository, ISessionRepository } from './index.js';

export interface ILearningSessionRepository extends ISessionRepository {
  findById(sessionId: string): Promise<Session | null>;
}

function mapSession(row: {
  id: string;
  studentId: string;
  educatorId: string;
  deviceId: string;
  source: string;
  startedAt: Date;
  endedAt: Date | null;
}): Session {
  return {
    id: row.id,
    studentId: row.studentId,
    educatorId: row.educatorId,
    deviceId: row.deviceId,
    source: row.source as 'CLASSROOM' | 'HOME',
    startedAt: row.startedAt.toISOString(),
    endedAt: row.endedAt?.toISOString(),
  };
}

function mapAttempt(row: {
  id: string;
  clientId: string;
  sessionId: string | null;
  assignmentId: string | null;
  studentId: string;
  activityId: string;
  source: string;
  difficulty: string;
  status: string;
  totalQuestions: number;
  correctCount: number;
  accuracy: number;
  retries: number;
  syncState: string;
  startedAt: Date;
  completedAt: Date | null;
  responses: Array<{
    id: string;
    questionId: string;
    selectedOptionId: string;
    isCorrect: boolean;
    retryCount: number;
    responseTimeMs: number;
    assistanceType?: string;
    hintUsed?: boolean;
    answeredAt: Date;
  }>;
}): Attempt {
  const responses: Response[] = row.responses.map((r) => ({
    id: r.id,
    questionId: r.questionId,
    selectedOptionId: r.selectedOptionId,
    isCorrect: r.isCorrect,
    retryCount: r.retryCount,
    responseTimeMs: r.responseTimeMs,
    assistanceType:
      (r.assistanceType as AssistanceClassification | undefined) ??
      deriveAssistanceClassification(r.retryCount + 1, Boolean(r.hintUsed)),
    hintUsed: Boolean(r.hintUsed),
    answeredAt: r.answeredAt.toISOString(),
  }));

  return {
    id: row.id,
    clientId: row.clientId,
    sessionId: row.sessionId ?? undefined,
    assignmentId: row.assignmentId ?? undefined,
    studentId: row.studentId,
    activityId: row.activityId,
    source: row.source as 'CLASSROOM' | 'HOME',
    difficulty: row.difficulty as DifficultyLevel,
    status: row.status as AttemptStatus,
    totalQuestions: row.totalQuestions,
    correctCount: row.correctCount,
    accuracy: row.accuracy,
    retries: row.retries,
    responses,
    startedAt: row.startedAt.toISOString(),
    completedAt: row.completedAt?.toISOString(),
    syncState: row.syncState as SyncState,
  };
}

export class PrismaSessionRepository implements ILearningSessionRepository {
  async findById(sessionId: string): Promise<Session | null> {
    const row = await prisma.session.findUnique({ where: { id: sessionId } });
    return row ? mapSession(row) : null;
  }
  async create(
    studentId: string,
    educatorId: string,
    deviceId: string,
    source: 'CLASSROOM' | 'HOME' = 'CLASSROOM',
  ): Promise<Session> {
    const row = await prisma.session.create({
      data: {
        studentId,
        educatorId,
        deviceId,
        source,
      },
    });
    return mapSession(row);
  }
  async end(sessionId: string): Promise<Session> {
    const row = await prisma.session.update({
      where: { id: sessionId },
      data: { endedAt: new Date() },
    });
    return mapSession(row);
  }
}

export class PrismaAttemptRepository implements IAttemptRepository {
  async findByClientId(clientId: string): Promise<Attempt | null> {
    const row = await prisma.attempt.findUnique({
      where: { clientId },
      include: { responses: { orderBy: { answeredAt: 'asc' } } },
    });
    return row ? mapAttempt(row) : null;
  }
  async findById(id: string): Promise<Attempt | null> {
    const row = await prisma.attempt.findUnique({
      where: { id },
      include: { responses: { orderBy: { answeredAt: 'asc' } } },
    });
    return row ? mapAttempt(row) : null;
  }
  async listByStudent(studentId: string): Promise<Attempt[]> {
    const rows = await prisma.attempt.findMany({
      where: { studentId },
      include: { responses: { orderBy: { answeredAt: 'asc' } } },
      orderBy: [{ completedAt: 'desc' }, { startedAt: 'desc' }],
    });
    return rows.map(mapAttempt);
  }
  async listByStudentActivityDifficulty(
    studentId: string,
    activityId: string,
    difficulty: DifficultyLevel,
  ): Promise<Attempt[]> {
    const row = await prisma.attempt.findMany({
      where: { studentId, activityId, difficulty },
      include: { responses: { orderBy: { answeredAt: 'asc' } } },
      orderBy: { startedAt: 'asc' },
    });
    return row.map(mapAttempt);
  }
  async createFromSubmission(
    input: SubmitAttemptInput,
    metrics: { totalQuestions: number; correctCount: number; accuracy: number; retries: number },
  ): Promise<Attempt> {
    const result = await this.createFromSubmissionWithAssignment(
      { ...input, assignmentId: undefined },
      metrics,
    );
    return result.attempt;
  }

  async recoverAssignmentStatusIfNotCompleted(
    assignmentId: string,
    status: AssignmentStatus,
    completedAt?: string,
  ): Promise<void> {
    await prisma.assignment.updateMany({
      where: { id: assignmentId, status: { not: 'COMPLETED' } },
      data: {
        status,
        completedAt: status === 'COMPLETED' && completedAt ? new Date(completedAt) : null,
      },
    });
  }

  async createFromSubmissionWithAssignment(
    input: SubmitAttemptInput,
    metrics: { totalQuestions: number; correctCount: number; accuracy: number; retries: number },
  ): Promise<{ attempt: Attempt; duplicate: boolean }> {
    try {
      const attempt = await prisma.$transaction(async (tx) => {
        const row = await tx.attempt.create({
          data: {
            clientId: input.clientId,
            sessionId: input.sessionId ?? null,
            assignmentId: input.assignmentId ?? null,
            studentId: input.studentId,
            activityId: input.activityId,
            source: input.source ?? 'CLASSROOM',
            difficulty: input.difficulty,
            status: input.status,
            totalQuestions: metrics.totalQuestions,
            correctCount: metrics.correctCount,
            accuracy: metrics.accuracy,
            retries: metrics.retries,
            syncState: 'SYNCED',
            startedAt: new Date(input.startedAt),
            completedAt: new Date(input.completedAt),
            responses: {
              create: input.responses.map((r) => ({
                questionId: r.questionId,
                selectedOptionId: r.selectedOptionId,
                isCorrect: r.isCorrect,
                retryCount: r.retryCount,
                responseTimeMs: r.responseTimeMs,
                assistanceType:
                  r.assistanceType ??
                  deriveAssistanceClassification(r.retryCount + 1, Boolean(r.hintUsed)),
                hintUsed: Boolean(r.hintUsed),
                answeredAt: new Date(r.answeredAt),
              })),
            },
          },
          include: { responses: { orderBy: { answeredAt: 'asc' } } },
        });

        if (input.assignmentId) {
          await tx.assignment.updateMany({
            where: { id: input.assignmentId, status: { not: 'COMPLETED' } },
            data: {
              status: input.status,
              completedAt: input.status === 'COMPLETED' ? new Date(input.completedAt) : null,
            },
          });
        }

        return mapAttempt(row);
      });
      return { attempt, duplicate: false };
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        const existing = await this.findByClientId(input.clientId);
        if (existing) {
          if (existing.assignmentId) {
            const targetStatus: AssignmentStatus =
              existing.status === 'COMPLETED' ? 'COMPLETED' : 'INCOMPLETE';
            await this.recoverAssignmentStatusIfNotCompleted(
              existing.assignmentId,
              targetStatus,
              existing.completedAt,
            );
          }
          return { attempt: existing, duplicate: true };
        }
      }
      throw err;
    }
  }
}
