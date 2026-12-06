/**
 * server/src/service/learning_engine
 * Responsibility: Validates submitted learning attempts, computes accuracy/retry metrics,
 * and persists completed or incomplete session outcomes (UC-10).
 */
import type {
    Attempt,
    Response,
    Session,
    Student,
    SubmitAttemptInput,
    UserRole,
} from '@shared/models/index.js';
import type {
    IActivityRepository,
    IAssignmentRepository,
    IAttemptRepository,
    IStudentRepository,
} from '@data/repositories/index.js';
import type { ILearningSessionRepository } from '@data/repositories/learning.repositories.js';
import { ForbiddenError, NotFoundError, ValidationError } from '@infra/error_handling/index.js';
import { recordAudit } from '@infra/logging_audit/index.js';

export const LEARNING_ENGINE_PACKAGE = 'service.learning_engine';

export interface StartSessionInput {
    studentId: string;
    deviceId: string;
}

export interface SubmitAttemptResult {
    attempt: Attempt;
    duplicate: boolean;
}

export class LearningEngineService {
    constructor(
        private readonly sessionRepo: ILearningSessionRepository,
        private readonly attemptRepo: IAttemptRepository,
        private readonly studentRepo: IStudentRepository,
        private readonly activityRepo: IActivityRepository,
        private readonly assignmentRepo: IAssignmentRepository,
    ) { }

    private async assertStudentAccess(
        actorId: string,
        actorRole: UserRole,
        studentId: string,
    ): Promise<Student> {
        const student = await this.studentRepo.findById(studentId);
        if (!student || !student.isActive) {
            throw new NotFoundError('Learner not found or inactive.');
        }

        if (actorRole !== 'ADMIN') {
            const assigned = await this.studentRepo.isEducatorAssigned(actorId, studentId);
            if (!assigned) {
                throw new ForbiddenError('You are not assigned to this learner.');
            }
        }

        return student;
    }

    async startSession(
        actorId: string,
        actorRole: UserRole,
        input: StartSessionInput,
    ): Promise<Session> {
        const student = await this.assertStudentAccess(actorId, actorRole, input.studentId);
        const session = await this.sessionRepo.create(
            input.studentId,
            actorId,
            input.deviceId.trim() || 'web-client',
        );

        await recordAudit({
            userId: actorId,
            action: 'START_LEARNING_SESSION',
            resource: `session:${session.id}`,
            details: `Started learning session for ${student.displayName} on ${session.deviceId}`,
        });

        return session;
    }

    async endSession(
        actorId: string,
        actorRole: UserRole,
        sessionId: string,
    ): Promise<Session> {
        const existing = await this.sessionRepo.findById(sessionId);
        if (!existing) {
            throw new NotFoundError('Learning session not found.');
        }

        await this.assertStudentAccess(actorId, actorRole, existing.studentId);

        if (existing.endedAt) {
            return existing;
        }

        const ended = await this.sessionRepo.end(sessionId);

        await recordAudit({
            userId: actorId,
            action: 'END_LEARNING_SESSION',
            resource: `session:${ended.id}`,
            details: `Ended learning session for student ${ended.studentId}`,
        });

        return ended;
    }

    async submitAttempt(
        actorId: string,
        actorRole: UserRole,
        input: SubmitAttemptInput,
    ): Promise<SubmitAttemptResult> {
        const student = await this.assertStudentAccess(actorId, actorRole, input.studentId);

        // Idempotency: return existing attempt if clientId was already synced
        const existing = await this.attemptRepo.findByClientId(input.clientId);
        if (existing) {
            if (existing.studentId !== input.studentId) {
                throw new ForbiddenError('Attempt clientId belongs to a different learner.');
            }
            return { attempt: existing, duplicate: true };
        }

        const activity = await this.activityRepo.findById(input.activityId);
        if (!activity || !activity.isActive) {
            throw new NotFoundError('Activity not found or inactive.');
        }

        if (!activity.supportedDifficulties.includes(input.difficulty)) {
            throw new ValidationError(
                `Activity "${activity.title}" does not support difficulty ${input.difficulty}.`,
            );
        }

        if (input.sessionId) {
            const session = await this.sessionRepo.findById(input.sessionId);
            if (!session) {
                throw new NotFoundError('Learning session not found.');
            }
            if (session.studentId !== input.studentId) {
                throw new ValidationError('Session does not belong to the specified learner.');
            }
        }

        let linkedAssignmentStatus: string | null = null;
        if (input.assignmentId) {
            const assignment = await this.assignmentRepo.findById(input.assignmentId);
            if (!assignment) {
                throw new NotFoundError('Assignment not found.');
            }
            if (
                assignment.studentId !== input.studentId ||
                assignment.activityId !== input.activityId
            ) {
                throw new ValidationError(
                    'Assignment does not match the specified learner or activity.',
                );
            }
            linkedAssignmentStatus = assignment.status;
        }

        // Authoritative server-side scoring against activity questions
        const questions = activity.questionsByDifficulty[input.difficulty] ?? [];
        const questionById = new Map(questions.map((q) => [q.id, q]));

        const validatedResponses: Response[] = input.responses.map((r) => {
            const question = questionById.get(r.questionId);
            if (!question) {
                throw new ValidationError(
                    `Question "${r.questionId}" does not exist in activity "${activity.code}" (${input.difficulty}).`,
                );
            }
            return {
                questionId: r.questionId,
                selectedOptionId: r.selectedOptionId,
                isCorrect: r.selectedOptionId === question.correctOptionId,
                retryCount: Math.max(0, Math.floor(r.retryCount)),
                responseTimeMs: Math.max(0, Math.floor(r.responseTimeMs)),
                answeredAt: r.answeredAt,
            };
        });

        const totalQuestions = questions.length;
        const correctCount = validatedResponses.filter((r) => r.isCorrect).length;
        const retries = validatedResponses.reduce((sum, r) => sum + r.retryCount, 0);
        const accuracy =
            totalQuestions > 0
                ? Number(((correctCount / totalQuestions) * 100).toFixed(1))
                : 0;

        const attempt = await this.attemptRepo.createFromSubmission(
            {
                ...input,
                responses: validatedResponses,
            },
            {
                totalQuestions,
                correctCount,
                accuracy,
                retries,
            },
        );

        if (input.assignmentId && linkedAssignmentStatus !== 'COMPLETED') {
            await this.assignmentRepo.updateStatus(
                input.assignmentId,
                input.status,
                input.status === 'COMPLETED' ? input.completedAt : undefined,
            );
        }

        await recordAudit({
            userId: actorId,
            action: 'SUBMIT_ATTEMPT',
            resource: `attempt:${attempt.id}`,
            details: `${student.displayName} ${attempt.status} ${activity.code} (${attempt.difficulty}) — ${attempt.accuracy}%`,
        });

        return { attempt, duplicate: false };
    }

    async listStudentAttempts(
        actorId: string,
        actorRole: UserRole,
        studentId: string,
    ): Promise<Attempt[]> {
        await this.assertStudentAccess(actorId, actorRole, studentId);
        return this.attemptRepo.listByStudent(studentId);
    }
}