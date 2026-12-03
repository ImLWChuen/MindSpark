import { Prisma } from '@prisma/client';
import { prisma } from '../database_adapter/index.js';
import {
  DEFAULT_PREFERENCES,
  type ApprovalStatus,
  type AuditLog,
  type CreateStudentInput,
  type CreateUserInput,
  type DifficultyLevel,
  type Preference,
  type Student,
  type UpdateStudentInput,
  type UpdateUserInput,
  type User,
  type UserRole,
} from '@shared/models/index.js';
import { ConflictError } from '@infra/error_handling/index.js';
import type { IAuditLogRepository, IStudentRepository, IUserRepository } from './index.js';

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function mapUser(row: {
  id: string;
  username: string;
  email: string;
  fullName: string;
  role: string;
  approvalStatus: string;
  termsAcceptedVersion: string | null;
  privacyAcceptedVersion: string | null;
  legalAcceptedAt: Date | null;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}): User {
  return {
    id: row.id,
    username: row.username,
    email: row.email,
    fullName: row.fullName,
    role: row.role as UserRole,
    approvalStatus: row.approvalStatus as ApprovalStatus,
    termsAcceptedVersion: row.termsAcceptedVersion,
    privacyAcceptedVersion: row.privacyAcceptedVersion,
    legalAcceptedAt: row.legalAcceptedAt ? row.legalAcceptedAt.toISOString() : null,
    isActive: row.isActive,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function mapStudent(row: {
  id: string;
  displayName: string;
  ageGroup: string | null;
  avatarColor: string;
  notes: string | null;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
  preferences: {
    audioEnabled: boolean;
    animationEnabled: boolean;
    difficulty: string;
    rewardsEnabled: boolean;
    celebrationSoundEnabled: boolean;
    visualHighContrast: boolean;
  } | null;
  educatorAccess: Array<{ educatorId: string }>;
}): Student {
  return {
    id: row.id,
    displayName: row.displayName,
    ageGroup: row.ageGroup ?? undefined,
    avatarColor: row.avatarColor,
    notes: row.notes ?? undefined,
    isActive: row.isActive,
    preferences: row.preferences
      ? {
          audioEnabled: row.preferences.audioEnabled,
          animationEnabled: row.preferences.animationEnabled,
          difficulty: row.preferences.difficulty as DifficultyLevel,
          rewardsEnabled: row.preferences.rewardsEnabled,
          celebrationSoundEnabled: row.preferences.celebrationSoundEnabled,
          visualHighContrast: row.preferences.visualHighContrast,
        }
      : { ...DEFAULT_PREFERENCES },
    assignedEducators: row.educatorAccess.map((e) => e.educatorId),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function handleUniqueConflict(err: unknown): never {
  if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
    throw new ConflictError('An account with this email or username already exists.');
  }
  throw err;
}

export class PrismaUserRepository implements IUserRepository {
  async findById(id: string): Promise<User | null> {
    const row = await prisma.user.findUnique({ where: { id } });
    return row ? mapUser(row) : null;
  }

  private async findRowByNormalizedEmail(email: string) {
    const norm = normalizeEmail(email);
    const exact = await prisma.user.findUnique({ where: { email: norm } });
    if (exact) return exact;

    // Fallback for legacy mixed-case emails in SQLite without silently merging collisions
    const allUsers = await prisma.user.findMany();
    const matches = allUsers.filter((u) => u.email.trim().toLowerCase() === norm);
    if (matches.length > 1) {
      throw new ConflictError(
        'Multiple accounts match this email. Please contact your centre administrator.',
        'ACCOUNT_COLLISION',
      );
    }
    return matches[0] ?? null;
  }

  async findByUsernameWithPassword(
    identifier: string,
  ): Promise<(User & { passwordHash: string | null }) | null> {
    const trimmed = identifier.trim();
    if (!trimmed) return null;

    if (trimmed.includes('@')) {
      const [emailMatch, legacyUsernameMatch] = await Promise.all([
        this.findRowByNormalizedEmail(trimmed),
        prisma.user.findUnique({ where: { username: trimmed } }),
      ]);

      if (emailMatch && legacyUsernameMatch && emailMatch.id !== legacyUsernameMatch.id) {
        throw new ConflictError(
          'This identifier matches multiple accounts. Please contact your centre administrator.',
          'ACCOUNT_COLLISION',
        );
      }

      const row = emailMatch ?? legacyUsernameMatch;
      return row ? { ...mapUser(row), passwordHash: row.passwordHash } : null;
    }

    const row = await prisma.user.findUnique({ where: { username: trimmed } });
    return row ? { ...mapUser(row), passwordHash: row.passwordHash } : null;
  }

  async findByEmail(email: string): Promise<User | null> {
    const row = await this.findRowByNormalizedEmail(email);
    return row ? mapUser(row) : null;
  }

  async findByGoogleSub(googleSub: string): Promise<User | null> {
    const row = await prisma.user.findUnique({ where: { googleSub } });
    return row ? mapUser(row) : null;
  }

  async findByAppleSub(appleSub: string): Promise<User | null> {
    const row = await prisma.user.findUnique({ where: { appleSub } });
    return row ? mapUser(row) : null;
  }

  async listEducators(): Promise<User[]> {
    const rows = await prisma.user.findMany({
      where: { role: 'EDUCATOR' },
      orderBy: [{ approvalStatus: 'desc' }, { fullName: 'asc' }],
    });
    return rows.map(mapUser);
  }

  async create(input: CreateUserInput & { passwordHash: string }): Promise<User> {
    try {
      const email = normalizeEmail(input.email);
      const row = await prisma.user.create({
        data: {
          username: (input.username ?? email).trim(),
          email,
          fullName: input.fullName.trim(),
          passwordHash: input.passwordHash,
          role: input.role,
          approvalStatus: 'APPROVED',
          isActive: true,
        },
      });
      return mapUser(row);
    } catch (err) {
      handleUniqueConflict(err);
    }
  }

  async createPendingEducator(input: {
    username: string;
    email: string;
    fullName: string;
    passwordHash?: string;
    googleSub?: string;
    appleSub?: string;
    termsAcceptedVersion?: string;
    privacyAcceptedVersion?: string;
    legalAcceptedAt?: Date;
  }): Promise<User> {
    try {
      const row = await prisma.user.create({
        data: {
          username: input.username.trim(),
          email: normalizeEmail(input.email),
          fullName: input.fullName.trim(),
          passwordHash: input.passwordHash ?? null,
          googleSub: input.googleSub ?? null,
          appleSub: input.appleSub ?? null,
          termsAcceptedVersion: input.termsAcceptedVersion ?? null,
          privacyAcceptedVersion: input.privacyAcceptedVersion ?? null,
          legalAcceptedAt: input.legalAcceptedAt ?? null,
          role: 'EDUCATOR',
          approvalStatus: 'PENDING',
          isActive: false,
        },
      });
      return mapUser(row);
    } catch (err) {
      handleUniqueConflict(err);
    }
  }

  async update(id: string, input: UpdateUserInput & { passwordHash?: string }): Promise<User> {
    try {
      const row = await prisma.user.update({
        where: { id },
        data: {
          email: input.email ? normalizeEmail(input.email) : undefined,
          fullName: input.fullName?.trim(),
          isActive: input.isActive,
          approvalStatus: input.approvalStatus,
          passwordHash: input.passwordHash,
        },
      });
      return mapUser(row);
    } catch (err) {
      handleUniqueConflict(err);
    }
  }

  async linkProviderSub(id: string, provider: 'google' | 'apple', sub: string): Promise<User> {
    try {
      const row = await prisma.user.update({
        where: { id },
        data: provider === 'google' ? { googleSub: sub } : { appleSub: sub },
      });
      return mapUser(row);
    } catch (err) {
      handleUniqueConflict(err);
    }
  }

  async createPasswordResetToken(
    userId: string,
    tokenHash: string,
    expiresAt: Date,
  ): Promise<void> {
    await prisma.passwordResetToken.create({
      data: {
        userId,
        tokenHash,
        expiresAt,
      },
    });
  }

  async consumePasswordResetTokenAndUpdatePassword(
    tokenHash: string,
    passwordHash: string,
  ): Promise<string | null> {
    return prisma.$transaction(async (tx) => {
      const now = new Date();
      const claimed = await tx.passwordResetToken.updateMany({
        where: {
          tokenHash,
          usedAt: null,
          expiresAt: { gt: now },
        },
        data: { usedAt: now },
      });

      if (claimed.count !== 1) {
        return null;
      }

      const tokenRow = await tx.passwordResetToken.findUnique({
        where: { tokenHash },
        select: { userId: true },
      });
      if (!tokenRow) {
        throw new Error('Claimed token record could not be loaded');
      }

      await tx.user.update({
        where: { id: tokenRow.userId },
        data: { passwordHash },
      });

      return tokenRow.userId;
    });
  }
}

export class PrismaStudentRepository implements IStudentRepository {
  async findById(id: string): Promise<Student | null> {
    const row = await prisma.student.findUnique({
      where: { id },
      include: { preferences: true, educatorAccess: true },
    });
    return row ? mapStudent(row) : null;
  }

  async listByEducator(educatorId: string): Promise<Student[]> {
    const rows = await prisma.student.findMany({
      where: { educatorAccess: { some: { educatorId } } },
      include: { preferences: true, educatorAccess: true },
      orderBy: { displayName: 'asc' },
    });
    return rows.map(mapStudent);
  }

  async listAll(): Promise<Student[]> {
    const rows = await prisma.student.findMany({
      include: { preferences: true, educatorAccess: true },
      orderBy: { displayName: 'asc' },
    });
    return rows.map(mapStudent);
  }

  async create(input: CreateStudentInput, assignedEducatorId?: string): Promise<Student> {
    const row = await prisma.student.create({
      data: {
        displayName: input.displayName,
        ageGroup: input.ageGroup,
        avatarColor: input.avatarColor ?? '#2563EB',
        notes: input.notes,
        preferences: {
          create: { ...DEFAULT_PREFERENCES, ...input.preferences },
        },
        educatorAccess: assignedEducatorId
          ? { create: { educatorId: assignedEducatorId } }
          : undefined,
      },
      include: { preferences: true, educatorAccess: true },
    });
    return mapStudent(row);
  }

  async update(id: string, input: UpdateStudentInput): Promise<Student> {
    const row = await prisma.student.update({
      where: { id },
      data: {
        displayName: input.displayName,
        ageGroup: input.ageGroup,
        avatarColor: input.avatarColor,
        notes: input.notes,
        isActive: input.isActive,
      },
      include: { preferences: true, educatorAccess: true },
    });
    return mapStudent(row);
  }

  async updatePreferences(studentId: string, prefs: Partial<Preference>): Promise<Preference> {
    const row = await prisma.preference.upsert({
      where: { studentId },
      update: prefs,
      create: { studentId, ...DEFAULT_PREFERENCES, ...prefs },
    });
    return {
      audioEnabled: row.audioEnabled,
      animationEnabled: row.animationEnabled,
      difficulty: row.difficulty as DifficultyLevel,
      rewardsEnabled: row.rewardsEnabled,
      celebrationSoundEnabled: row.celebrationSoundEnabled,
      visualHighContrast: row.visualHighContrast,
    };
  }

  async assignEducator(studentId: string, educatorId: string): Promise<void> {
    await prisma.educatorStudentAccess.upsert({
      where: { educatorId_studentId: { educatorId, studentId } },
      update: {},
      create: { educatorId, studentId },
    });
  }

  async unassignEducator(studentId: string, educatorId: string): Promise<void> {
    await prisma.educatorStudentAccess.deleteMany({
      where: { educatorId, studentId },
    });
  }

  async isEducatorAssigned(educatorId: string, studentId: string): Promise<boolean> {
    const count = await prisma.educatorStudentAccess.count({
      where: { educatorId, studentId },
    });
    return count > 0;
  }
}

export class PrismaAuditLogRepository implements IAuditLogRepository {
  async record(entry: Omit<AuditLog, 'id' | 'createdAt'>): Promise<AuditLog> {
    const row = await prisma.auditLog.create({
      data: {
        userId: entry.userId,
        action: entry.action,
        resource: entry.resource,
        details: entry.details,
      },
    });
    return {
      id: row.id,
      userId: row.userId ?? undefined,
      action: row.action,
      resource: row.resource,
      details: row.details ?? undefined,
      createdAt: row.createdAt.toISOString(),
    };
  }
}
