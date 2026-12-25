/**
- server/src/service/assignment_service
- Responsibility: Assigning activities with difficulty level and ordering the student queue (UC-08).
 */
import type { Assignment, CreateAssignmentInput, UserRole } from '@shared/models/index.js';
import type {
  IActivityRepository,
  IAssignmentRepository,
  IStudentRepository,
} from '@data/repositories/index.js';
import { ForbiddenError, NotFoundError, ValidationError } from '@infra/error_handling/index.js';
import { recordAudit } from '@infra/logging_audit/index.js';
import { notificationService } from '@service/notification_service/index.js';

export const ASSIGNMENT_SERVICE_PACKAGE = 'service.assignment_service';

export class AssignmentService {
  constructor(
    private readonly assignmentRepo: IAssignmentRepository,
    private readonly studentRepo: IStudentRepository,
    private readonly activityRepo: IActivityRepository,
  ) {}

  private async verifyStudentAccess(
    actorId: string,
    actorRole: UserRole,
    studentId: string,
  ): Promise<void> {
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
  }

  async listStudentQueue(
    actorId: string,
    actorRole: UserRole,
    studentId: string,
  ): Promise<Assignment[]> {
    await this.verifyStudentAccess(actorId, actorRole, studentId);
    return this.assignmentRepo.listByStudent(studentId);
  }

  async assignActivity(
    actorId: string,
    actorRole: UserRole,
    input: CreateAssignmentInput,
  ): Promise<Assignment> {
    await this.verifyStudentAccess(actorId, actorRole, input.studentId);
    const student = await this.studentRepo.findById(input.studentId);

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
      details: `Assigned ${activity.code} (${input.difficulty}) to ${student?.displayName ?? input.studentId}`,
    });

    await notificationService.notifyAssignmentUpdated({
      studentId: input.studentId,
      studentName: student?.displayName ?? 'Learner',
      activityTitle: activity.title,
      difficulty: input.difficulty,
      assignmentId: created.id,
      action: 'ASSIGNED',
      actorUserId: actorId,
    });

    return created;
  }

  async reorderStudentQueue(
    actorId: string,
    actorRole: UserRole,
    studentId: string,
    orderedAssignmentIds: string[],
  ): Promise<Assignment[]> {
    await this.verifyStudentAccess(actorId, actorRole, studentId);
    const updated = await this.assignmentRepo.reorder(studentId, orderedAssignmentIds);
    await recordAudit({
      userId: actorId,
      action: 'REORDER_QUEUE',
      resource: `student:${studentId}`,
      details: `Reordered ${orderedAssignmentIds.length} queue items`,
    });
    return updated;
  }

  async removeAssignment(
    actorId: string,
    actorRole: UserRole,
    assignmentId: string,
  ): Promise<void> {
    const existing = await this.assignmentRepo.findById(assignmentId);
    if (!existing) {
      throw new NotFoundError('Assignment not found.');
    }

    await this.verifyStudentAccess(actorId, actorRole, existing.studentId);
    if (existing.status === 'COMPLETED') {
      throw new ValidationError('Completed assignments cannot be removed.');
    }

    // Read display labels BEFORE deleting so lookup failures can never fail a completed deletion or skip audit.
    const [studentResult, activityResult] = await Promise.allSettled([
      this.studentRepo.findById(existing.studentId),
      this.activityRepo.findById(existing.activityId),
    ]);
    const studentName =
      studentResult.status === 'fulfilled' && studentResult.value?.displayName
        ? studentResult.value.displayName
        : 'Learner';
    const activityTitle =
      activityResult.status === 'fulfilled' && activityResult.value?.title
        ? activityResult.value.title
        : 'Activity';

    await this.assignmentRepo.remove(assignmentId);
    await recordAudit({
      userId: actorId,
      action: 'REMOVE_ASSIGNMENT',
      resource: `assignment:${assignmentId}`,
      details: `Removed assignment from learner ${existing.studentId}`,
    });
    await notificationService.notifyAssignmentUpdated({
      studentId: existing.studentId,
      studentName,
      activityTitle,
      difficulty: existing.difficulty,
      assignmentId,
      action: 'REMOVED',
      actorUserId: actorId,
    });
  }
}
