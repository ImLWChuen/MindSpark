/**
 * server/src/service/profile_service
 * Responsibility: Manages educator/admin user profiles, student profiles, learning preferences,
 * and educator-to-student access permissions (UC-01..UC-06).
 */
import crypto from 'node:crypto';
import {
  DEFAULT_SENSORY_CONFIG,
  validateStrictSensoryConfig,
  type CreateStudentInput,
  type CreateUserInput,
  type DevelopmentalTier,
  type Preference,
  type SensoryConfig,
  type SensoryProfileAuditEntry,
  type Student,
  type StudentTierAuditEntry,
  type UpdateStudentInput,
  type UpdateUserInput,
  type User,
} from '@shared/models/index.js';
import type { IStudentRepository, IUserRepository } from '@data/repositories/index.js';
import {
  generateInternalUsername,
  hashPassword,
  sha256Token,
  verifyPassword,
} from '@infra/authentication/index.js';
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnauthorizedError,
  ValidationError,
} from '@infra/error_handling/index.js';
import { recordAudit } from '@infra/logging_audit/index.js';
import { normalizeEmail } from '@data/repositories/prisma.repositories.js';
import { PrismaProfileAuditRepository } from '@data/repositories/classroom.repositories.js';
import { prisma } from '@data/database_adapter/index.js';
import { notificationService } from '@service/notification_service/index.js';

export class ProfileService {
  private readonly profileAuditRepo = new PrismaProfileAuditRepository();

  constructor(
    private readonly userRepo: IUserRepository,
    private readonly studentRepo: IStudentRepository,
  ) {}

  // --- Admin: Educator Account Management (UC-05) ---
  async listEducators(): Promise<User[]> {
    return this.userRepo.listEducators();
  }

  async createEducator(actorUserId: string, input: Omit<CreateUserInput, 'role'>): Promise<User> {
    const email = normalizeEmail(input.email);
    const existingEmail = await this.userRepo.findByEmail(email);
    if (existingEmail) {
      throw new ConflictError(`An account with email "${email}" already exists.`);
    }
    const username = input.username?.trim() || generateInternalUsername(email);
    const passwordHash = await hashPassword(input.password);
    const created = await this.userRepo.create({
      ...input,
      email,
      username,
      role: 'EDUCATOR',
      passwordHash,
    });
    await recordAudit({
      userId: actorUserId,
      action: 'CREATE_EDUCATOR',
      resource: `USER:${created.id}`,
      details: `Created educator ${created.email}`,
    });
    return created;
  }

  async updateEducator(
    actorUserId: string,
    educatorId: string,
    input: UpdateUserInput,
  ): Promise<User> {
    const existing = await this.userRepo.findById(educatorId);
    if (!existing || existing.role !== 'EDUCATOR') {
      throw new NotFoundError('Educator not found');
    }
    const passwordHash = input.password ? await hashPassword(input.password) : undefined;
    const updated = await this.userRepo.update(educatorId, {
      email: input.email,
      fullName: input.fullName,
      isActive: input.isActive,
      approvalStatus: input.approvalStatus,
      passwordHash,
    });
    await recordAudit({
      userId: actorUserId,
      action: 'UPDATE_EDUCATOR',
      resource: `USER:${educatorId}`,
      details: `Updated educator ${updated.username}`,
    });
    return updated;
  }

  async approveEducator(actorUserId: string, educatorId: string): Promise<User> {
    const existing = await this.userRepo.findById(educatorId);
    if (!existing || existing.role !== 'EDUCATOR') {
      throw new NotFoundError('Educator not found');
    }
    const updated = await this.userRepo.update(educatorId, {
      approvalStatus: 'APPROVED',
      isActive: true,
    });
    await recordAudit({
      userId: actorUserId,
      action: 'APPROVE_EDUCATOR',
      resource: `USER:${educatorId}`,
      details: `Approved educator ${updated.username}`,
    });
    await notificationService.notifyEducatorApproved({
      userId: updated.id,
      email: updated.email,
      fullName: updated.fullName,
    });
    return updated;
  }

  async rejectEducator(actorUserId: string, educatorId: string): Promise<User> {
    const existing = await this.userRepo.findById(educatorId);
    if (!existing || existing.role !== 'EDUCATOR') {
      throw new NotFoundError('Educator not found');
    }
    const updated = await this.userRepo.update(educatorId, {
      approvalStatus: 'REJECTED',
      isActive: false,
    });
    await recordAudit({
      userId: actorUserId,
      action: 'REJECT_EDUCATOR',
      resource: `USER:${educatorId}`,
      details: `Rejected educator ${updated.username}`,
    });
    return updated;
  }

  // --- Admin: Access Permissions (UC-06) ---
  async listAllStudents(): Promise<Student[]> {
    return this.studentRepo.listAll();
  }

  async assignStudentToEducator(
    actorUserId: string,
    educatorId: string,
    studentId: string,
  ): Promise<void> {
    const educator = await this.userRepo.findById(educatorId);
    if (!educator || educator.role !== 'EDUCATOR') {
      throw new NotFoundError('Educator not found');
    }
    const student = await this.studentRepo.findById(studentId);
    if (!student) {
      throw new NotFoundError('Student not found');
    }
    await this.studentRepo.assignEducator(studentId, educatorId);
    await notificationService.notifyStudentAssigned({
      educatorId,
      studentId,
      studentName: student.displayName,
    });
    await recordAudit({
      userId: actorUserId,
      action: 'ASSIGN_STUDENT_ACCESS',
      resource: `STUDENT:${studentId}`,
      details: `Assigned student ${student.displayName} to educator ${educator.username}`,
    });
  }

  async unassignStudentFromEducator(
    actorUserId: string,
    educatorId: string,
    studentId: string,
  ): Promise<void> {
    await this.studentRepo.unassignEducator(studentId, educatorId);
    await notificationService.revokeStudentNotifications(educatorId, studentId);
    await recordAudit({
      userId: actorUserId,
      action: 'UNASSIGN_STUDENT_ACCESS',
      resource: `STUDENT:${studentId}`,
      details: `Unassigned educator ${educatorId} from student ${studentId}`,
    });
  }

  // --- Educator: Assigned Student Profiles (UC-02) ---
  async listStudentsForUser(userId: string, role: 'ADMIN' | 'EDUCATOR'): Promise<Student[]> {
    return role === 'ADMIN' ? this.studentRepo.listAll() : this.studentRepo.listByEducator(userId);
  }

  async getStudentById(actorUserId: string, studentId: string): Promise<Student> {
    const student = await this.studentRepo.findById(studentId);
    if (!student) {
      throw new NotFoundError('Student not found');
    }
    await recordAudit({
      userId: actorUserId,
      action: 'VIEW_STUDENT_PROFILE',
      resource: `STUDENT:${student.id}`,
    });
    return student;
  }

  async createStudent(
    actorUserId: string,
    role: 'ADMIN' | 'EDUCATOR',
    input: CreateStudentInput,
  ): Promise<Student> {
    const assignedEducatorId = role === 'EDUCATOR' ? actorUserId : undefined;
    const student = await this.studentRepo.create(input, assignedEducatorId);
    await recordAudit({
      userId: actorUserId,
      action: 'CREATE_STUDENT',
      resource: `STUDENT:${student.id}`,
      details: `Created student ${student.displayName}`,
    });
    return student;
  }

  async updateStudent(
    actorUserId: string,
    studentId: string,
    input: UpdateStudentInput,
  ): Promise<Student> {
    const existing = await this.studentRepo.findById(studentId);
    if (!existing) {
      throw new NotFoundError('Student not found');
    }
    const updated = await this.studentRepo.update(studentId, input);
    if (input.developmentalTier && input.developmentalTier !== existing.developmentalTier) {
      await this.profileAuditRepo.recordTierChange({
        studentId,
        previousTier: existing.developmentalTier ?? null,
        newTier: input.developmentalTier,
        changedById: actorUserId,
        reason: input.tierOverrideReason,
      });
    }
    await recordAudit({
      userId: actorUserId,
      action: 'UPDATE_STUDENT',
      resource: `STUDENT:${studentId}`,
      details: `Updated student ${updated.displayName}`,
    });
    return updated;
  }

  async listStudentTierHistory(studentId: string): Promise<StudentTierAuditEntry[]> {
    return this.profileAuditRepo.listTierHistory(studentId);
  }

  // --- Educator: Learning Preferences & Sensory Profile Engine (UC-03) ---
  async getPreferences(studentId: string): Promise<Preference> {
    const student = await this.studentRepo.findById(studentId);
    if (!student) {
      throw new NotFoundError('Student not found');
    }
    return student.preferences;
  }

  async updatePreferences(
    actorUserId: string,
    studentId: string,
    prefs: Partial<Preference>,
    options?: { isLearnerInitiated?: boolean; educatorOverride?: boolean; reason?: string },
  ): Promise<Preference> {
    const student = await this.studentRepo.findById(studentId);
    if (!student) {
      throw new NotFoundError('Student not found');
    }

    if (student.preferences.sensoryLocked && options?.isLearnerInitiated) {
      throw new ForbiddenError(
        'Sensory settings are locked by an educator and cannot be modified by the learner.',
      );
    }

    if (prefs.sensoryConfig !== undefined) {
      const validation = validateStrictSensoryConfig(prefs.sensoryConfig);
      if (!validation.valid) {
        throw new ValidationError(validation.errors.join(' '));
      }
      prefs = { ...prefs, sensoryConfig: validation.config };
    }

    const previousSnapshot: SensoryConfig =
      student.preferences.sensoryConfig ?? DEFAULT_SENSORY_CONFIG;
    const updated = await this.studentRepo.updatePreferences(studentId, {
      ...prefs,
      ...(prefs.sensoryLocked !== undefined
        ? { sensoryLockedById: prefs.sensoryLocked ? actorUserId : null }
        : {}),
    });

    if (prefs.sensoryConfig !== undefined || prefs.sensoryLocked !== undefined) {
      let action: SensoryProfileAuditEntry['action'] = 'UPDATE_SENSORY';
      if (prefs.sensoryLocked === true) action = 'LOCK_SENSORY';
      else if (prefs.sensoryLocked === false) action = 'UNLOCK_SENSORY';
      else if (options?.educatorOverride) action = 'EDUCATOR_OVERRIDE';

      await this.profileAuditRepo.recordSensoryAudit({
        studentId,
        actorId: actorUserId,
        action,
        previousSnapshot,
        nextSnapshot: updated.sensoryConfig ?? previousSnapshot,
        locked: Boolean(updated.sensoryLocked),
        reason: options?.reason,
      });
    }

    await recordAudit({
      userId: actorUserId,
      action:
        prefs.sensoryLocked !== undefined
          ? prefs.sensoryLocked
            ? 'LOCK_SENSORY_SETTINGS'
            : 'UNLOCK_SENSORY_SETTINGS'
          : 'UPDATE_LEARNING_PREFERENCES',
      resource: `STUDENT:${studentId}`,
      details: JSON.stringify({
        difficulty: updated.difficulty,
        sensoryLocked: updated.sensoryLocked,
        theme: updated.sensoryConfig?.visual.theme,
      }),
    });
    return updated;
  }

  async listSensoryAuditHistory(studentId: string): Promise<SensoryProfileAuditEntry[]> {
    return this.profileAuditRepo.listSensoryHistory(studentId);
  }

  // --- Tier-Specific Learner Quick-Entry (Emoji PIN / 4-digit PIN / Username+PIN / Teacher QR) ---
  async configureLearnerQuickAccess(
    actorUserId: string,
    studentId: string,
    input: {
      quickPin?: string;
      quickPinType?: 'EMOJI_PIN' | 'NUMERIC_PIN' | 'USERNAME_PIN';
      learnerUsername?: string;
      issueQrToken?: boolean;
    },
  ): Promise<{ qrToken?: string; quickPinType?: string; learnerUsername?: string }> {
    const student = await this.studentRepo.findById(studentId);
    if (!student) throw new NotFoundError('Student not found');

    const updateData: Record<string, unknown> = {};
    if (input.quickPin !== undefined) {
      const trimmedPin = input.quickPin.trim();
      if (trimmedPin.length < 2 || trimmedPin.length > 32) {
        throw new ValidationError('Quick PIN must be between 2 and 32 characters.');
      }
      updateData.quickPinHash = await hashPassword(trimmedPin);
      updateData.quickPinType =
        input.quickPinType ??
        (student.developmentalTier === 'KINDERGARTEN'
          ? 'EMOJI_PIN'
          : student.developmentalTier === 'TEEN'
            ? 'USERNAME_PIN'
            : 'NUMERIC_PIN');
    }
    if (input.learnerUsername !== undefined) {
      updateData.learnerUsername = input.learnerUsername.trim().toLowerCase() || null;
    }

    let rawQrToken: string | undefined;
    if (input.issueQrToken) {
      rawQrToken = crypto.randomBytes(24).toString('hex');
      updateData.qrLoginTokenHash = sha256Token(rawQrToken);
    }

    await prisma.student.update({
      where: { id: studentId },
      data: updateData,
    });

    await recordAudit({
      userId: actorUserId,
      action: 'CONFIGURE_LEARNER_QUICK_ACCESS',
      resource: `STUDENT:${studentId}`,
      details: `Updated learner quick-entry credentials (qrIssued=${Boolean(rawQrToken)})`,
    });

    return {
      qrToken: rawQrToken,
      quickPinType: (updateData.quickPinType as string | undefined) ?? undefined,
      learnerUsername: (updateData.learnerUsername as string | undefined) ?? undefined,
    };
  }

  async verifyLearnerQuickEntry(input: {
    studentId?: string;
    learnerUsername?: string;
    quickPin?: string;
    qrToken?: string;
  }): Promise<Student> {
    if (input.qrToken) {
      const hash = sha256Token(input.qrToken.trim());
      const row = await prisma.student.findUnique({ where: { qrLoginTokenHash: hash } });
      if (!row || !row.isActive) {
        throw new UnauthorizedError('Teacher QR code is invalid or learner is inactive.');
      }
      const student = await this.studentRepo.findById(row.id);
      if (!student) throw new UnauthorizedError('Learner not found.');
      return student;
    }

    const row = input.studentId
      ? await prisma.student.findUnique({ where: { id: input.studentId } })
      : input.learnerUsername
        ? await prisma.student.findUnique({
            where: { learnerUsername: input.learnerUsername.trim().toLowerCase() },
          })
        : null;

    if (!row || !row.isActive || !row.quickPinHash || !input.quickPin) {
      throw new UnauthorizedError('Incorrect learner PIN or credentials.');
    }

    const valid = await verifyPassword(input.quickPin.trim(), row.quickPinHash);
    if (!valid) {
      throw new UnauthorizedError('Incorrect learner PIN or credentials.');
    }

    const student = await this.studentRepo.findById(row.id);
    if (!student) throw new UnauthorizedError('Learner not found.');
    return student;
  }

  async overrideStudentTier(
    actorUserId: string,
    studentId: string,
    newTier: DevelopmentalTier,
    reason?: string,
  ): Promise<Student> {
    return this.updateStudent(actorUserId, studentId, {
      developmentalTier: newTier,
      tierOverrideReason: reason,
    });
  }
}
