import { prisma } from '../database_adapter/index.js';
import type {
  AppNotification,
  NotificationEntityType,
  NotificationType,
} from '@shared/types/notification.types.js';

export interface CreateNotificationInput {
  userId: string;
  type: NotificationType;
  title: string;
  body: string;
  href?: string;
  entityType?: NotificationEntityType;
  entityId?: string;
}

export interface ListNotificationsOptions {
  unreadOnly?: boolean;
  type?: NotificationType;
  limit?: number;
  cursor?: string;
}

export interface INotificationRepository {
  create(input: CreateNotificationInput): Promise<AppNotification>;
  createMany(inputs: CreateNotificationInput[]): Promise<number>;
  listForUser(
    userId: string,
    options?: ListNotificationsOptions,
  ): Promise<{ notifications: AppNotification[]; total: number; nextCursor?: string }>;
  countUnread(userId: string): Promise<number>;
  markRead(userId: string, notificationId: string): Promise<AppNotification | null>;
  markAllRead(userId: string): Promise<number>;
  findAssignedEducatorIdsForStudent(studentId: string): Promise<string[]>;
  findUserEmail(userId: string): Promise<{ email: string; fullName: string } | null>;
  existsRecentForEntity(
    userId: string,
    type: NotificationType,
    entityId: string,
    since: Date,
  ): Promise<boolean>;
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
  async create(input: CreateNotificationInput): Promise<AppNotification> {
    const row = await prisma.notification.create({
      data: {
        userId: input.userId,
        type: input.type,
        title: input.title,
        body: input.body,
        href: input.href ?? null,
        entityType: input.entityType ?? null,
        entityId: input.entityId ?? null,
      },
    });
    return mapNotification(row);
  }

  async createMany(inputs: CreateNotificationInput[]): Promise<number> {
    if (inputs.length === 0) return 0;
    const res = await prisma.notification.createMany({
      data: inputs.map((input) => ({
        userId: input.userId,
        type: input.type,
        title: input.title,
        body: input.body,
        href: input.href ?? null,
        entityType: input.entityType ?? null,
        entityId: input.entityId ?? null,
      })),
    });
    return res.count;
  }

  async listForUser(
    userId: string,
    options: ListNotificationsOptions = {},
  ): Promise<{ notifications: AppNotification[]; total: number; nextCursor?: string }> {
    const limit = Math.max(1, Math.min(50, options.limit ?? 20));
    const where = {
      userId,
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

  async countUnread(userId: string): Promise<number> {
    return prisma.notification.count({
      where: { userId, readAt: null },
    });
  }

  async markRead(userId: string, notificationId: string): Promise<AppNotification | null> {
    const existing = await prisma.notification.findFirst({
      where: { id: notificationId, userId },
    });
    if (!existing) return null;
    if (existing.readAt) return mapNotification(existing);

    const updated = await prisma.notification.update({
      where: { id: existing.id },
      data: { readAt: new Date() },
    });
    return mapNotification(updated);
  }

  async markAllRead(userId: string): Promise<number> {
    const res = await prisma.notification.updateMany({
      where: { userId, readAt: null },
      data: { readAt: new Date() },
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

  async findUserEmail(userId: string): Promise<{ email: string; fullName: string } | null> {
    return prisma.user.findUnique({
      where: { id: userId },
      select: { email: true, fullName: true },
    });
  }

  async existsRecentForEntity(
    userId: string,
    type: NotificationType,
    entityId: string,
    since: Date,
  ): Promise<boolean> {
    const count = await prisma.notification.count({
      where: {
        userId,
        type,
        entityId,
        createdAt: { gte: since },
      },
    });
    return count > 0;
  }
}
