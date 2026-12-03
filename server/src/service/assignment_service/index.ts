/**
 * server/src/service/assignment_service
 * Responsibility: Assigning activities with difficulty level and ordering the student queue (UC-08).
 */
import type { Assignment, CreateAssignmentInput, UserRole } from '@shared/models/index.js';
import type {
  IActivityRepository,
  IAssignmentRepository,
  IStudentRepository,
} from '@data/repositories/index.js';
import { ForbiddenError, NotFoundError, ValidationError } from '@infra/error_handling/index.js';
import { recordAudit } from '@infra/logging_audit/index.js';

export const ASSIGNMENT_SERVICE_PACKAGE = 'service.assignment_service';

export class AssignmentService {
  constructor(
    private readonly assignmentRepo: IAssignmentRepository,
    private readonly studentRepo: IStudentRepository,
    private readonly activityRepo: IActivityRepository,
  ) {}

  async assignActivity(
    actorId: string,
    actorRole: UserRole,
    input: CreateAssignmentInput,
  ): Promise<Assignment> {
    const student = await this.studentRepo.findById(input.studentId);
    if (!student || !student.isActive) {
      throw new NotFoundError('Learner not found or inactive.');
    }

    if (actorRole !== 'ADMIN') {
      const assigned = await this.studentRepo.isEducatorAssigned(actorId, input.studentId);
      if (!assigned) {
        throw new ForbiddenError('You are not assigned to this learner.');
      }
    }

    const activity = await this.activityRepo.findById(input.activityId);
    if (!activity || !activity.isActive) {
      throw new NotFoundError('Activity not found or inactive.');
    }

    if (!activity.supportedDifficulties.includes(input.difficulty)) {
      throw new ValidationError(
        `Activity "${activity.title}" does not support ${input.difficulty}.`,
      );
    }

    const created = await this.assignmentRepo.create(actorId, input);
    await recordAudit({
      userId: actorId,
      action: 'ASSIGN_ACTIVITY',
      resource: `assignment:${created.id}`,
      details: `Assigned ${activity.code} (${input.difficulty}) to ${student.displayName}`,
    });

    return created;
  }
}
