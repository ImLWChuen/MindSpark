/**
 * server/src/service/profile_service
 * Responsibility: Manages educator/admin user profiles, student profiles, learning preferences,
 * and educator-to-student access permissions (UC-01..UC-06).
 */
import type {
  CreateStudentInput,
  CreateUserInput,
  Preference,
  Student,
  UpdateStudentInput,
  UpdateUserInput,
  User,
} from '@shared/models/index.js';
import type { IStudentRepository, IUserRepository } from '@data/repositories/index.js';
import { generateInternalUsername, hashPassword } from '@infra/authentication/index.js';
import { ConflictError, NotFoundError } from '@infra/error_handling/index.js';
import { recordAudit } from '@infra/logging_audit/index.js';
import { normalizeEmail } from '@data/repositories/prisma.repositories.js';
import { notificationService } from '@service/notification_service/index.js';

export class ProfileService {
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
    await recordAudit({
      userId: actorUserId,
      action: 'UPDATE_STUDENT',
      resource: `STUDENT:${studentId}`,
      details: `Updated student ${updated.displayName}`,
    });
    return updated;
  }

  // --- Educator: Learning Preferences (UC-03) ---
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
  ): Promise<Preference> {
    const student = await this.studentRepo.findById(studentId);
    if (!student) {
      throw new NotFoundError('Student not found');
    }
    const updated = await this.studentRepo.updatePreferences(studentId, prefs);
    await recordAudit({
      userId: actorUserId,
      action: 'UPDATE_LEARNING_PREFERENCES',
      resource: `STUDENT:${studentId}`,
      details: JSON.stringify(prefs),
    });
    return updated;
  }
}
