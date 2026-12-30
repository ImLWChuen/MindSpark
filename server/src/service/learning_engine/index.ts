/**
 * server/src/service/learning_engine
 * Responsibility: Validates submitted learning attempts, computes accuracy/retry metrics,
 * and persists completed or incomplete session outcomes (UC-10).
 */
import {
  deriveAssistanceClassification,
  resolveQuestionsForProgression,
  type ActivityQuestion,
  type Assignment,
  type Attempt,
  type Response,
  type Session,
  type Student,
  type SubmitAttemptInput,
  type UserRole,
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
import { notificationService } from '@service/notification_service/index.js';

export const LEARNING_ENGINE_PACKAGE = 'service.learning_engine';

export interface StartSessionInput {
  studentId: string;
  deviceId: string;
  source?: 'CLASSROOM' | 'HOME';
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
  ) {}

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
      input.source ?? 'CLASSROOM',
    );

    await recordAudit({
      userId: actorId,
      action: 'START_LEARNING_SESSION',
      resource: `session:${session.id}`,
      details: `Started learning session for ${student.displayName} on ${session.deviceId}`,
    });

    return session;
  }

  async endSession(actorId: string, actorRole: UserRole, sessionId: string): Promise<Session> {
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
      if (existing.assignmentId) {
        await this.attemptRepo.recoverAssignmentStatusIfNotCompleted(
          existing.assignmentId,
          existing.status === 'COMPLETED' ? 'COMPLETED' : 'INCOMPLETE',
          existing.completedAt,
        );
      }
      return { attempt: existing, duplicate: true };
    }

    // Allow completing/syncing attempts for archived activities so in-flight or offline
    // learner work is never discarded when an activity is removed from the active catalog.
    const activity = await this.activityRepo.findById(input.activityId);
    if (!activity) {
      throw new NotFoundError('Activity not found.');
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

    let linkedAssignment: Assignment | null = null;
    if (input.assignmentId) {
      const assignment = await this.assignmentRepo.findById(input.assignmentId);
      if (!assignment) {
        throw new NotFoundError('Assignment not found.');
      }
      if (
        assignment.studentId !== input.studentId ||
        assignment.activityId !== input.activityId ||
        assignment.difficulty !== input.difficulty
      ) {
        throw new ValidationError(
          'Assignment does not match the specified learner, activity, or difficulty.',
        );
      }
      linkedAssignment = assignment;
    }

    // Authoritative server-side scoring against activity questions.
    // Supports full difficulty banks as well as assignments scoped to a single progression level.
    const difficultyQuestions = activity.questionsByDifficulty[input.difficulty] ?? [];
    const progressionQuestions = linkedAssignment?.progressionLevel
      ? resolveQuestionsForProgression(activity, linkedAssignment.progressionLevel)
      : [];
    const matchesProgressionSet =
      progressionQuestions.length > 0 &&
      input.responses.length > 0 &&
      input.responses.every((r) => progressionQuestions.some((q) => q.id === r.questionId)) &&
      (input.status !== 'COMPLETED' || input.responses.length === progressionQuestions.length);

    const questions: ActivityQuestion[] = matchesProgressionSet
      ? progressionQuestions
      : difficultyQuestions;
    const questionById = new Map(questions.map((q) => [q.id, q]));

    const seenQuestionIds = new Set<string>();
    for (const r of input.responses) {
      if (seenQuestionIds.has(r.questionId)) {
        throw new ValidationError(
          `Question "${r.questionId}" appears more than once in this attempt.`,
        );
      }
      seenQuestionIds.add(r.questionId);
    }

    const validatedResponses: Response[] = input.responses.map((r) => {
      const question = questionById.get(r.questionId);
      if (!question) {
        throw new ValidationError(
          `Question "${r.questionId}" does not exist in activity "${activity.code}" (${input.difficulty}).`,
        );
      }
      const safeRetry = Math.max(0, Math.floor(r.retryCount));
      const hintUsed = Boolean(r.hintUsed);
      const derivedAssistance = deriveAssistanceClassification(safeRetry + 1, hintUsed);
      const assistanceRank = { INDEPENDENT: 0, HINT_ASSISTED: 1, GUIDED: 2 } as const;
      // Never allow client-supplied INDEPENDENT to contradict recorded retries or hints (#47)
      const effectiveAssistance =
        r.assistanceType && assistanceRank[r.assistanceType] >= assistanceRank[derivedAssistance]
          ? r.assistanceType
          : derivedAssistance;
      return {
        questionId: r.questionId,
        selectedOptionId: r.selectedOptionId,
        isCorrect: r.selectedOptionId === question.correctOptionId,
        retryCount: safeRetry,
        responseTimeMs: Math.max(0, Math.floor(r.responseTimeMs)),
        assistanceType: effectiveAssistance,
        hintUsed,
        answeredAt: r.answeredAt,
      };
    });

    if (input.status === 'COMPLETED' && validatedResponses.length !== questions.length) {
      throw new ValidationError(
        'All questions in the activity must be answered before marking an attempt as COMPLETED.',
      );
    }

    const totalQuestions = questions.length;
    const correctCount = validatedResponses.filter((r) => r.isCorrect).length;
    const retries = validatedResponses.reduce((sum, r) => sum + r.retryCount, 0);
    const accuracy =
      totalQuestions > 0 ? Number(((correctCount / totalQuestions) * 100).toFixed(1)) : 0;

    const { attempt, duplicate } = await this.attemptRepo.createFromSubmissionWithAssignment(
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

    if (duplicate) {
      if (attempt.studentId !== input.studentId) {
        throw new ForbiddenError('Attempt clientId belongs to a different learner.');
      }
      return { attempt, duplicate: true };
    }

    await recordAudit({
      userId: actorId,
      action: 'SUBMIT_ATTEMPT',
      resource: `attempt:${attempt.id}`,
      details: `${student.displayName} ${attempt.status} ${activity.code} (${attempt.difficulty}) — ${attempt.accuracy}%`,
    });

    if (attempt.status === 'COMPLETED') {
      await notificationService.notifySessionCompleted({
        studentId: student.id,
        studentName: student.displayName,
        activityTitle: activity.title,
        accuracy: attempt.accuracy,
        attemptId: attempt.id,
        actorUserId: actorId,
      });
    }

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
