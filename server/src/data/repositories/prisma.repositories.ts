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
import type { IAuditLogRepository, IStudentRepository, IUserRepository } from './index.js';

function mapUser(row: {
  id: string;
  username: string;
  email: string;
  fullName: string;
  role: string;
  approvalStatus: string;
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

export class PrismaUserRepository implements IUserRepository {
  async findById(id: string): Promise<User | null> {
    const row = await prisma.user.findUnique({ where: { id } });
    return row ? mapUser(row) : null;
  }

  async findByUsernameWithPassword(
    identifier: string,
  ): Promise<(User & { passwordHash: string | null }) | null> {
    const row = await prisma.user.findFirst({
      where: {
        OR: [{ username: identifier }, { email: identifier }],
      },
    });
    if (!row) return null;
    return { ...mapUser(row), passwordHash: row.passwordHash };
  }

  async findByEmail(email: string): Promise<User | null> {
    const row = await prisma.user.findUnique({ where: { email } });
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
    const row = await prisma.user.create({
      data: {
        username: input.username,
        email: input.email,
        fullName: input.fullName,
        passwordHash: input.passwordHash,
        role: input.role,
        approvalStatus: 'APPROVED',
        isActive: true,
      },
    });
    return mapUser(row);
  }

  async createPendingEducator(input: {
    username: string;
    email: string;
    fullName: string;
    passwordHash?: string;
    googleSub?: string;
    appleSub?: string;
  }): Promise<User> {
    const row = await prisma.user.create({
      data: {
        username: input.username,
        email: input.email,
        fullName: input.fullName,
        passwordHash: input.passwordHash ?? null,
        googleSub: input.googleSub ?? null,
        appleSub: input.appleSub ?? null,
        role: 'EDUCATOR',
        approvalStatus: 'PENDING',
        isActive: false,
      },
    });
    return mapUser(row);
  }

  async update(id: string, input: UpdateUserInput & { passwordHash?: string }): Promise<User> {
    const row = await prisma.user.update({
      where: { id },
      data: {
        email: input.email,
        fullName: input.fullName,
        isActive: input.isActive,
        approvalStatus: input.approvalStatus,
        passwordHash: input.passwordHash,
      },
    });
    return mapUser(row);
  }

  async linkProviderSub(id: string, provider: 'google' | 'apple', sub: string): Promise<User> {
    const row = await prisma.user.update({
      where: { id },
      data: provider === 'google' ? { googleSub: sub } : { appleSub: sub },
    });
    return mapUser(row);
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

  async findValidPasswordResetToken(
    tokenHash: string,
  ): Promise<{ id: string; userId: string; expiresAt: Date; usedAt: Date | null } | null> {
    return prisma.passwordResetToken.findUnique({
      where: { tokenHash },
      select: { id: true, userId: true, expiresAt: true, usedAt: true },
    });
  }

  async consumePasswordResetTokenAndUpdatePassword(
    tokenId: string,
    userId: string,
    passwordHash: string,
  ): Promise<void> {
    await prisma.$transaction([
      prisma.passwordResetToken.update({
        where: { id: tokenId },
        data: { usedAt: new Date() },
      }),
      prisma.user.update({
        where: { id: userId },
        data: { passwordHash },
      }),
    ]);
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
