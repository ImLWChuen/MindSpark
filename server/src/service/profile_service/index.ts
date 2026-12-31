/**
 * server/src/service/profile_service
 * Responsibility: Manages educator/admin user profiles, student profiles, learning preferences,
 * and educator-to-student access permissions (UC-01..UC-06).
 */
import crypto from 'node:crypto';
import {
  deriveSuggestedTier,
  getAgeTierValidationError,
  validateStrictSensoryConfig,
  type CreateStudentInput,
  type CreateUserInput,
  type DevelopmentalTier,
  type Preference,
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
  invalidateLearnerAccessCache,
  invalidateUserAccessCache,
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
    invalidateUserAccessCache(educatorId);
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
    invalidateUserAccessCache(educatorId);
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
    invalidateUserAccessCache(educatorId);
    await recordAudit({
      userId: actorUserId,
      action: 'REJECT_EDUCATOR',
      resource: `USER:${educatorId}`,
      details: `Rejected educator ${updated.username}`,
    });
    return updated;
  }

  async revokeEducator(actorUserId: string, educatorId: string): Promise<User> {
    if (actorUserId === educatorId) {
      throw new ForbiddenError('Administrators cannot revoke their own account.');
    }
    const existing = await this.userRepo.findById(educatorId);
    if (!existing || existing.role !== 'EDUCATOR') {
      throw new NotFoundError('Educator not found');
    }
    const updated = await this.userRepo.update(educatorId, {
      isActive: false,
    });
    invalidateUserAccessCache(educatorId);
    await recordAudit({
      userId: actorUserId,
      action: 'REVOKE_EDUCATOR_ACCESS',
      resource: `USER:${educatorId}`,
      details: `Revoked platform access for educator ${updated.username}`,
    });
    return updated;
  }

  async restoreEducator(actorUserId: string, educatorId: string): Promise<User> {
    const existing = await this.userRepo.findById(educatorId);
    if (!existing || existing.role !== 'EDUCATOR') {
      throw new NotFoundError('Educator not found');
    }
    const updated = await this.userRepo.update(educatorId, {
      approvalStatus: 'APPROVED',
      isActive: true,
    });
    invalidateUserAccessCache(educatorId);
    await recordAudit({
      userId: actorUserId,
      action: 'RESTORE_EDUCATOR_ACCESS',
      resource: `USER:${educatorId}`,
      details: `Restored platform access for educator ${updated.username}`,
    });
    return updated;
  }

  async deleteEducatorPermanently(actorUserId: string, educatorId: string): Promise<void> {
    const existing = await this.userRepo.findById(educatorId);
    if (!existing || existing.role !== 'EDUCATOR') {
      throw new NotFoundError('Educator not found');
    }
    if (existing.isActive || existing.approvalStatus === 'PENDING') {
      throw new ValidationError(
        'Revoke or reject educator access before permanently deleting this account.',
      );
    }
    await this.userRepo.deletePermanently(educatorId);
    invalidateUserAccessCache(educatorId);
    await recordAudit({
      userId: actorUserId,
      action: 'DELETE_EDUCATOR_PERMANENT',
      resource: `USER:${educatorId}`,
      details: `Permanently deleted educator account and history for ${existing.fullName} (${existing.email})`,
    });
  }

  // --- Admin: Access Permissions (UC-06) ---
  async listAllStudents(): Promise<Student[]> {
    return this.studentRepo.listAll();
  }

  async revokeStudentAccess(actorUserId: string, studentId: string): Promise<Student> {
    const existing = await this.studentRepo.findById(studentId);
    if (!existing) {
      throw new NotFoundError('Student not found');
    }
    const updated = await this.studentRepo.update(
      studentId,
      { isActive: false },
      { actorId: actorUserId, previousTier: existing.developmentalTier ?? null },
    );
    invalidateLearnerAccessCache(studentId);
    await recordAudit({
      userId: actorUserId,
      action: 'REVOKE_STUDENT_ACCESS',
      resource: `STUDENT:${studentId}`,
      details: `Revoked learner access for ${updated.displayName}`,
    });
    return updated;
  }

  async restoreStudentAccess(actorUserId: string, studentId: string): Promise<Student> {
    const existing = await this.studentRepo.findById(studentId);
    if (!existing) {
      throw new NotFoundError('Student not found');
    }
    const updated = await this.studentRepo.update(
      studentId,
      { isActive: true },
      { actorId: actorUserId, previousTier: existing.developmentalTier ?? null },
    );
    invalidateLearnerAccessCache(studentId);
    await recordAudit({
      userId: actorUserId,
      action: 'RESTORE_STUDENT_ACCESS',
      resource: `STUDENT:${studentId}`,
      details: `Restored learner access for ${updated.displayName}`,
    });
    return updated;
  }

  async deleteStudentPermanently(actorUserId: string, studentId: string): Promise<void> {
    const existing = await this.studentRepo.findById(studentId);
    if (!existing) {
      throw new NotFoundError('Student not found');
    }
    if (existing.isActive) {
      throw new ValidationError(
        'Revoke learner access before permanently deleting this account and history.',
      );
    }
    await this.studentRepo.deletePermanently(studentId);
    invalidateLearnerAccessCache(studentId);
    await recordAudit({
      userId: actorUserId,
      action: 'DELETE_STUDENT_PERMANENT',
      resource: `STUDENT:${studentId}`,
      details: `Permanently deleted learner profile and learning history for ${existing.displayName}`,
    });
  }

  async revokeAllEducatorsFromStudent(actorUserId: string, studentId: string): Promise<Student> {
    const existing = await this.studentRepo.findById(studentId);
    if (!existing) {
      throw new NotFoundError('Student not found');
    }
    await Promise.all(
      existing.assignedEducators.map(async (educatorId) => {
        await this.studentRepo.unassignEducator(studentId, educatorId);
        await notificationService.revokeStudentNotifications(educatorId, studentId);
      }),
    );
    const updated = (await this.studentRepo.findById(studentId)) ?? {
      ...existing,
      assignedEducators: [],
    };
    await recordAudit({
      userId: actorUserId,
      action: 'REVOKE_ALL_STUDENT_ACCESS',
      resource: `STUDENT:${studentId}`,
      details: `Revoked all educator visibility (${existing.assignedEducators.length}) for ${existing.displayName}`,
    });
    return updated;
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
    const ageTierError = getAgeTierValidationError(input.ageGroup, input.developmentalTier);
    if (ageTierError) {
      throw new ValidationError(ageTierError);
    }
    if (input.audioCuesRequired) {
      if (input.preferences?.audioEnabled === false) {
        throw new ValidationError(
          'Audio Prompts cannot be disabled when Audio cues required is enabled.',
        );
      }
      if (input.preferences?.sensoryConfig?.audio.narrationVol === 0) {
        throw new ValidationError(
          'Narration volume cannot be 0% when Audio cues required is enabled.',
        );
      }
    }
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
    let normalizedInput = input;
    const effectiveAge = input.ageGroup !== undefined ? input.ageGroup : existing.ageGroup;
    const effectiveTier =
      input.developmentalTier !== undefined ? input.developmentalTier : existing.developmentalTier;
    const ageTierError = getAgeTierValidationError(effectiveAge, effectiveTier);
    if (ageTierError) {
      if (input.ageGroup !== undefined && input.developmentalTier === undefined) {
        normalizedInput = {
          ...input,
          developmentalTier: deriveSuggestedTier(input.ageGroup),
        };
      } else {
        throw new ValidationError(ageTierError);
      }
    }
    const updated = await this.studentRepo.update(studentId, normalizedInput, {
      actorId: actorUserId,
      previousTier: existing.developmentalTier ?? null,
      reason: input.tierOverrideReason,
    });
    if (input.isActive !== undefined) {
      invalidateLearnerAccessCache(studentId);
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

    if (
      student.preferences.sensoryLocked &&
      prefs.sensoryLocked !== false &&
      !options?.educatorOverride
    ) {
      throw new ForbiddenError(
        'Sensory settings are locked. Unlock settings before making changes.',
      );
    }

    if (prefs.sensoryConfig !== undefined) {
      const validation = validateStrictSensoryConfig(prefs.sensoryConfig);
      if (!validation.valid) {
        throw new ValidationError(validation.errors.join(' '));
      }
      prefs = { ...prefs, sensoryConfig: validation.config };
    }

    if (student.audioCuesRequired) {
      if (prefs.audioEnabled === false) {
        throw new ValidationError(
          'Audio Prompts cannot be disabled while Audio cues required is turned on for this learner.',
        );
      }
      if (prefs.sensoryConfig && prefs.sensoryConfig.audio.narrationVol === 0) {
        throw new ValidationError(
          'Narration volume cannot be set to 0% while Audio cues required is turned on for this learner.',
        );
      }
    }

    const auditAction: SensoryProfileAuditEntry['action'] | undefined =
      prefs.sensoryLocked === true
        ? 'LOCK_SENSORY'
        : prefs.sensoryLocked === false
          ? 'UNLOCK_SENSORY'
          : options?.educatorOverride
            ? 'EDUCATOR_OVERRIDE'
            : undefined;

    const updated = await this.studentRepo.updatePreferences(
      studentId,
      {
        ...prefs,
        ...(prefs.sensoryLocked !== undefined
          ? { sensoryLockedById: prefs.sensoryLocked ? actorUserId : null }
          : {}),
      },
      {
        actorId: actorUserId,
        action: auditAction,
        reason: options?.reason,
      },
    );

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
        audioEnabled: updated.audioEnabled,
        animationEnabled: updated.animationEnabled,
        visualHighContrast: updated.visualHighContrast,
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

    const VALID_EMOJI_CODES = new Set(['SUN', 'STAR', 'APPLE', 'CAT', 'FLOWER', 'CAR']);
    const updateData: Record<string, unknown> = {};
    if (input.quickPin !== undefined) {
      const trimmedPin = input.quickPin.trim();
      const resolvedPinType =
        input.quickPinType ??
        (student.developmentalTier === 'KINDERGARTEN'
          ? 'EMOJI_PIN'
          : student.developmentalTier === 'TEEN'
            ? 'USERNAME_PIN'
            : 'NUMERIC_PIN');

      if (resolvedPinType === 'NUMERIC_PIN') {
        if (!/^\d{4}$/.test(trimmedPin)) {
          throw new ValidationError('Primary numeric PIN must be exactly 4 digits (e.g. 1234).');
        }
      } else if (resolvedPinType === 'EMOJI_PIN') {
        const parts = trimmedPin.split('-').filter(Boolean);
        if (
          parts.length < 2 ||
          parts.length > 3 ||
          !parts.every((code) => VALID_EMOJI_CODES.has(code))
        ) {
          throw new ValidationError(
            'Kindergarten picture PIN must be 2 or 3 supported picture codes joined with "-" (SUN, STAR, APPLE, CAT, FLOWER, CAR).',
          );
        }
      } else if (trimmedPin.length < 4 || trimmedPin.length > 32) {
        throw new ValidationError('Teen PIN must be between 4 and 32 characters.');
      }

      updateData.quickPinHash = await hashPassword(trimmedPin);
      updateData.quickPinType = resolvedPinType;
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

  async verifyLearnerQuickEntry(
    actorId: string,
    actorRole: 'ADMIN' | 'EDUCATOR',
    input: {
      studentId?: string;
      learnerUsername?: string;
      quickPin?: string;
      qrToken?: string;
    },
  ): Promise<Student> {
    let resolvedStudentId: string | null = null;

    if (input.qrToken) {
      const hash = sha256Token(input.qrToken.trim());
      const row = await prisma.student.findUnique({ where: { qrLoginTokenHash: hash } });
      if (!row || !row.isActive) {
        throw new UnauthorizedError('Teacher QR code is invalid or learner is inactive.');
      }
      resolvedStudentId = row.id;
    } else {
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
      resolvedStudentId = row.id;
    }

    // Enforce assigned-student authorization before returning any learner profile (#39, Arch #1)
    if (actorRole !== 'ADMIN') {
      const assigned = await this.studentRepo.isEducatorAssigned(actorId, resolvedStudentId);
      if (!assigned) {
        throw new ForbiddenError('You are not assigned to this learner.');
      }
    }

    const student = await this.studentRepo.findById(resolvedStudentId);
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
