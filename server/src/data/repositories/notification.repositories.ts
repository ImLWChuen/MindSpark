import { Prisma } from '@prisma/client';
import { prisma } from '../database_adapter/index.js';
import type { UserRole } from '@shared/models/index.js';
import type {
  AppNotification,
  NotificationEntityType,
  NotificationType,
} from '@shared/types/notification.types.js';

export interface CreateNotificationInput {
  userId: string;
  studentId?: string;
  type: NotificationType;
  title: string;
  body: string;
  href?: string;
  entityType?: NotificationEntityType;
  entityId?: string;
  dedupeKey?: string;
}

export interface ListNotificationsOptions {
  unreadOnly?: boolean;
  type?: NotificationType;
  limit?: number;
  cursor?: string;
  actorRole?: UserRole;
}

export interface UserEmailSettings {
  id: string;
  email: string;
  fullName: string;
  emailNotificationsEnabled: boolean;
  emailSessionCompleted: boolean;
  emailRewardUnlocked: boolean;
  emailObservationAdded: boolean;
  emailAssignmentUpdated: boolean;
  emailWeeklyReportReady: boolean;
}

export interface INotificationRepository {
  create(input: CreateNotificationInput): Promise<AppNotification>;
  createIfNotExistsByDedupeKey(
    input: CreateNotificationInput & { dedupeKey: string },
  ): Promise<{ created: boolean; notification?: AppNotification }>;
  createMany(inputs: CreateNotificationInput[]): Promise<number>;
  listForUser(
    userId: string,
    options?: ListNotificationsOptions,
  ): Promise<{ notifications: AppNotification[]; total: number; nextCursor?: string }>;
  countUnread(userId: string, actorRole?: UserRole): Promise<number>;
  markRead(
    userId: string,
    notificationId: string,
    actorRole?: UserRole,
  ): Promise<AppNotification | null>;
  markAllRead(userId: string, actorRole?: UserRole): Promise<number>;
  deleteForEducatorStudent(educatorId: string, studentId: string): Promise<number>;
  findAssignedEducatorIdsForStudent(studentId: string): Promise<string[]>;
  findUserEmail(userId: string): Promise<UserEmailSettings | null>;
  findUsersEmailSettings(userIds: string[]): Promise<UserEmailSettings[]>;
}

function mapNotification(row: {
  id: string;
  userId: string;
  type: string;
  title: string;
  body: string;
  href: string | null;
  entityType: string | null;
  entityId: string | null;
  readAt: Date | null;
  createdAt: Date;
}): AppNotification {
  return {
    id: row.id,
    userId: row.userId,
    type: row.type as NotificationType,
    title: row.title,
    body: row.body,
    href: row.href ?? undefined,
    entityType: (row.entityType as NotificationEntityType) ?? undefined,
    entityId: row.entityId ?? undefined,
    readAt: row.readAt ? row.readAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
  };
}

export class PrismaNotificationRepository implements INotificationRepository {
  private async buildAccessScopeWhere(
    userId: string,
    actorRole?: UserRole,
  ): Promise<Prisma.NotificationWhereInput> {
    if (actorRole === 'ADMIN') {
      return { userId };
    }
    const accessRows = await prisma.educatorStudentAccess.findMany({
      where: { educatorId: userId },
      select: { studentId: true },
    });
    const allowedStudentIds = accessRows.map((r) => r.studentId);
    return {
      userId,
      OR:
        allowedStudentIds.length > 0
          ? [{ studentId: null }, { studentId: { in: allowedStudentIds } }]
          : [{ studentId: null }],
    };
  }

  async create(input: CreateNotificationInput): Promise<AppNotification> {
    const row = await prisma.notification.create({
      data: {
        userId: input.userId,
        studentId: input.studentId ?? null,
        type: input.type,
        title: input.title,
        body: input.body,
        href: input.href ?? null,
        entityType: input.entityType ?? null,
        entityId: input.entityId ?? null,
        dedupeKey: input.dedupeKey ?? null,
      },
    });
    return mapNotification(row);
  }

  async createIfNotExistsByDedupeKey(
    input: CreateNotificationInput & { dedupeKey: string },
  ): Promise<{ created: boolean; notification?: AppNotification }> {
    const res = await prisma.notification.createMany({
      skipDuplicates: true,
      data: [
        {
          userId: input.userId,
          studentId: input.studentId ?? null,
          type: input.type,
          title: input.title,
          body: input.body,
          href: input.href ?? null,
          entityType: input.entityType ?? null,
          entityId: input.entityId ?? null,
          dedupeKey: input.dedupeKey,
        },
      ],
    });
    if (res.count === 0) {
      return { created: false };
    }
    const row = await prisma.notification.findUnique({ where: { dedupeKey: input.dedupeKey } });
    return { created: true, notification: row ? mapNotification(row) : undefined };
  }

  async createMany(inputs: CreateNotificationInput[]): Promise<number> {
    if (inputs.length === 0) return 0;
    const res = await prisma.notification.createMany({
      skipDuplicates: true,
      data: inputs.map((input) => ({
        userId: input.userId,
        studentId: input.studentId ?? null,
        type: input.type,
        title: input.title,
        body: input.body,
        href: input.href ?? null,
        entityType: input.entityType ?? null,
        entityId: input.entityId ?? null,
        dedupeKey: input.dedupeKey ?? null,
      })),
    });
    return res.count;
  }

  async listForUser(
    userId: string,
    options: ListNotificationsOptions = {},
  ): Promise<{ notifications: AppNotification[]; total: number; nextCursor?: string }> {
    const limit = Math.max(1, Math.min(50, options.limit ?? 20));
    const scopeWhere = await this.buildAccessScopeWhere(userId, options.actorRole);
    const where: Prisma.NotificationWhereInput = {
      ...scopeWhere,
      ...(options.unreadOnly ? { readAt: null } : {}),
      ...(options.type ? { type: options.type } : {}),
    };

    const [total, rows] = await Promise.all([
      prisma.notification.count({ where }),
      prisma.notification.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: limit + 1,
        ...(options.cursor
          ? {
              cursor: { id: options.cursor },
              skip: 1,
            }
          : {}),
      }),
    ]);

    const hasMore = rows.length > limit;
    const slice = hasMore ? rows.slice(0, limit) : rows;
    const nextCursor = hasMore ? slice[slice.length - 1]?.id : undefined;

    return {
      notifications: slice.map(mapNotification),
      total,
      nextCursor,
    };
  }

  async countUnread(userId: string, actorRole?: UserRole): Promise<number> {
    const scopeWhere = await this.buildAccessScopeWhere(userId, actorRole);
    return prisma.notification.count({
      where: { ...scopeWhere, readAt: null },
    });
  }

  async markRead(
    userId: string,
    notificationId: string,
    actorRole?: UserRole,
  ): Promise<AppNotification | null> {
    const scopeWhere = await this.buildAccessScopeWhere(userId, actorRole);
    const existing = await prisma.notification.findFirst({
      where: { ...scopeWhere, id: notificationId },
    });
    if (!existing) return null;
    if (existing.readAt) return mapNotification(existing);

    const updated = await prisma.notification.update({
      where: { id: existing.id },
      data: { readAt: new Date() },
    });
    return mapNotification(updated);
  }

  async markAllRead(userId: string, actorRole?: UserRole): Promise<number> {
    const scopeWhere = await this.buildAccessScopeWhere(userId, actorRole);
    const res = await prisma.notification.updateMany({
      where: { ...scopeWhere, readAt: null },
      data: { readAt: new Date() },
    });
    return res.count;
  }

  async deleteForEducatorStudent(educatorId: string, studentId: string): Promise<number> {
    const res = await prisma.notification.deleteMany({
      where: {
        userId: educatorId,
        OR: [{ studentId }, { entityType: { in: ['STUDENT', 'REPORT'] }, entityId: studentId }],
      },
    });
    return res.count;
  }

  async findAssignedEducatorIdsForStudent(studentId: string): Promise<string[]> {
    const rows = await prisma.educatorStudentAccess.findMany({
      where: {
        studentId,
        educator: { isActive: true, approvalStatus: 'APPROVED' },
      },
      select: { educatorId: true },
    });
    return rows.map((r) => r.educatorId);
  }

  async findUserEmail(userId: string): Promise<UserEmailSettings | null> {
    return prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        fullName: true,
        emailNotificationsEnabled: true,
        emailSessionCompleted: true,
        emailRewardUnlocked: true,
        emailObservationAdded: true,
        emailAssignmentUpdated: true,
        emailWeeklyReportReady: true,
      },
    });
  }

  async findUsersEmailSettings(userIds: string[]): Promise<UserEmailSettings[]> {
    if (userIds.length === 0) return [];
    return prisma.user.findMany({
      where: {
        id: { in: userIds },
        isActive: true,
        approvalStatus: 'APPROVED',
      },
      select: {
        id: true,
        email: true,
        fullName: true,
        emailNotificationsEnabled: true,
        emailSessionCompleted: true,
        emailRewardUnlocked: true,
        emailObservationAdded: true,
        emailAssignmentUpdated: true,
        emailWeeklyReportReady: true,
      },
    });
  }
}
