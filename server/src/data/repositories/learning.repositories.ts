/**
 * Prisma implementations for Session and Attempt persistence.
 */
import { prisma } from '../database_adapter/index.js';
import type {
    Attempt,
    AttemptStatus,
    DifficultyLevel,
    Response,
    Session,
    SubmitAttemptInput,
    SyncState,
} from '@shared/models/index.js';
import type { IAttemptRepository, ISessionRepository } from './index.js';

export interface ILearningSessionRepository extends ISessionRepository {
    findById(sessionId: string): Promise<Session | null>;
}

function mapSession(row: {
    id: string;
    studentId: string;
    educatorId: string;
    deviceId: string;
    startedAt: Date;
    endedAt: Date | null;
}): Session {
    return {
        id: row.id,
        studentId: row.studentId,
        educatorId: row.educatorId,
        deviceId: row.deviceId,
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
        answeredAt: r.answeredAt.toISOString(),
    }));

    return {
        id: row.id,
        clientId: row.clientId,
        sessionId: row.sessionId ?? undefined,
        assignmentId: row.assignmentId ?? undefined,
        studentId: row.studentId,
        activityId: row.activityId,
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
    async create(studentId: string, educatorId: string, deviceId: string): Promise<Session> {
        const row = await prisma.session.create({
            data: {
                studentId,
                educatorId,
                deviceId,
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
    async listByStudentActivityDifficulty(studentId: string, activityId: string, difficulty: DifficultyLevel): Promise<Attempt[]> {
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
        const row = await prisma.attempt.create({
            data: {
                clientId: input.clientId,
                sessionId: input.sessionId ?? null,
                assignmentId: input.assignmentId ?? null,
                studentId: input.studentId,
                activityId: input.activityId,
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
                        answeredAt: new Date(r.answeredAt),
                    })),
                },
            },
            include: { responses: { orderBy: { answeredAt: 'asc' } } },
        });
        return mapAttempt(row);
    }
}
