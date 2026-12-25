/**
 * server/src/service/notification_service
 * Responsibility: Persistent, authorization-scoped educator/admin notifications with
 * atomic deduplication, revocation cleanup, and Vercel-safe optional email delivery.
 */
import { waitUntil } from '@vercel/functions';
import type { UserRole } from '@shared/models/index.js';
import type {
  AppNotification,
  ListNotificationsResponse,
  MarkAllNotificationsReadResponse,
  MarkNotificationReadResponse,
  NotificationType,
} from '@shared/types/notification.types.js';
import { STICKER_CATALOG } from '@shared/models/stickerCatalog.js';
import {
  PrismaNotificationRepository,
  type CreateNotificationInput,
  type INotificationRepository,
  type ListNotificationsOptions,
} from '@data/repositories/notification.repositories.js';
import { sendEmail } from '@infra/configuration/email.js';
import { NotFoundError } from '@infra/error_handling/index.js';
import { logger } from '@infra/logging_audit/index.js';

export const NOTIFICATION_SERVICE_PACKAGE = 'service.notification_service';

export interface NotificationDeliveryOptions {
  /** Optional email mirror; silently skipped when SMTP_HOST is unset. */
  sendEmailCopy?: boolean;
}

function scheduleBackground(task: Promise<void>): void {
  const safeTask = task.catch(() => {
    // Already logged inside trySendEmailMirror; never emit unhandledRejection
  });
  try {
    waitUntil(safeTask);
  } catch {
    // Outside Vercel runtime, the promise runs cleanly in the current event loop
    void safeTask;
  }
}

export class NotificationService {
  constructor(private readonly repo: INotificationRepository) {}

  async listForUser(
    userId: string,
    options: ListNotificationsOptions = {},
  ): Promise<ListNotificationsResponse> {
    const [{ notifications, total, nextCursor }, unreadCount] = await Promise.all([
      this.repo.listForUser(userId, options),
      this.repo.countUnread(userId, options.actorRole),
    ]);
    return {
      notifications,
      unreadCount,
      total,
      hasMore: Boolean(nextCursor),
      nextCursor,
    };
  }

  async getUnreadCount(userId: string, actorRole?: UserRole): Promise<number> {
    return this.repo.countUnread(userId, actorRole);
  }

  async markRead(
    userId: string,
    notificationId: string,
    actorRole?: UserRole,
  ): Promise<MarkNotificationReadResponse> {
    const notification = await this.repo.markRead(userId, notificationId, actorRole);
    if (!notification) {
      throw new NotFoundError('Notification not found.');
    }
    const unreadCount = await this.repo.countUnread(userId, actorRole);
    return { notification, unreadCount };
  }

  async markAllRead(
    userId: string,
    actorRole?: UserRole,
  ): Promise<MarkAllNotificationsReadResponse> {
    const updatedCount = await this.repo.markAllRead(userId, actorRole);
    return { updatedCount, unreadCount: 0 };
  }

  async revokeStudentNotifications(educatorId: string, studentId: string): Promise<void> {
    try {
      await this.repo.deleteForEducatorStudent(educatorId, studentId);
    } catch (err) {
      logger.warn('notification_revocation_cleanup_failed', {
        educatorId,
        studentId,
        error: err instanceof Error ? err.message : 'Unknown error',
      });
    }
  }

  async notifyUser(
    input: CreateNotificationInput,
    options: NotificationDeliveryOptions = {},
  ): Promise<AppNotification> {
    const created = await this.repo.create(input);

    if (options.sendEmailCopy) {
      scheduleBackground(this.trySendEmailMirror(input.userId, input.title, input.body));
    }

    return created;
  }

  private async trySendEmailMirror(userId: string, title: string, body: string): Promise<void> {
    try {
      const recipient = await this.repo.findUserEmail(userId);
      if (!recipient?.email) return;
      await sendEmail({
        to: recipient.email,
        subject: `MindSpark — ${title}`,
        text: `${title}\n\n${body}\n`,
      });
    } catch (err) {
      logger.warn('notification_email_delivery_failed', {
        userId,
        error: err instanceof Error ? err.message : 'Unknown email error',
      });
    }
  }

  private async resolveRecipients(studentId: string, actorUserId?: string): Promise<string[]> {
    const assigned = await this.repo.findAssignedEducatorIdsForStudent(studentId);
    const unique = new Set<string>(assigned);
    if (actorUserId) {
      unique.add(actorUserId);
    }
    return Array.from(unique);
  }

  async notifySessionCompleted(params: {
    studentId: string;
    studentName: string;
    activityTitle: string;
    accuracy: number;
    attemptId: string;
    actorUserId?: string;
  }): Promise<void> {
    try {
      const recipients = await this.resolveRecipients(params.studentId, params.actorUserId);
      if (recipients.length === 0) return;

      const rounded = Math.round(params.accuracy);
      await this.repo.createMany(
        recipients.map((userId) => ({
          userId,
          studentId: params.studentId,
          type: 'SESSION_COMPLETED' as NotificationType,
          title: `${params.studentName} completed ${params.activityTitle}`,
          body: `Score: ${rounded}% accuracy. Open the progress report to review or add an observation.`,
          href: `#reports:${params.studentId}`,
          entityType: 'REPORT',
          entityId: params.studentId,
          dedupeKey: `session:${userId}:${params.attemptId}`,
        })),
      );
    } catch (err) {
      logger.warn('notification_trigger_failed', {
        event: 'SESSION_COMPLETED',
        error: err instanceof Error ? err.message : 'Unknown error',
      });
    }
  }

  async notifyRewardUnlocked(params: {
    studentId: string;
    studentName: string;
    starsEarned: number;
    newlyUnlockedStickers: string[];
    attemptId: string;
    actorUserId?: string;
  }): Promise<void> {
    try {
      if (params.starsEarned <= 0 && params.newlyUnlockedStickers.length === 0) return;
      const recipients = await this.resolveRecipients(params.studentId, params.actorUserId);
      if (recipients.length === 0) return;

      const stickerNames = params.newlyUnlockedStickers.map((code) => {
        const found = STICKER_CATALOG.find((s) => s.code === code);
        return found ? found.name : code;
      });
      const title =
        stickerNames.length > 0
          ? `${params.studentName} unlocked ${stickerNames.join(', ')}`
          : `${params.studentName} earned ${params.starsEarned} ${params.starsEarned === 1 ? 'star' : 'stars'}`;
      const body =
        stickerNames.length > 0
          ? `Earned +${params.starsEarned} ${params.starsEarned === 1 ? 'star' : 'stars'} and unlocked new sticker milestone${stickerNames.length > 1 ? 's' : ''}.`
          : `Confirmed completion reward recorded for ${params.studentName}.`;

      await this.repo.createMany(
        recipients.map((userId) => ({
          userId,
          studentId: params.studentId,
          type: 'REWARD_UNLOCKED' as NotificationType,
          title,
          body,
          href: `#reports:${params.studentId}`,
          entityType: 'REPORT',
          entityId: params.studentId,
          dedupeKey: `reward:${userId}:${params.attemptId}`,
        })),
      );
    } catch (err) {
      logger.warn('notification_trigger_failed', {
        event: 'REWARD_UNLOCKED',
        error: err instanceof Error ? err.message : 'Unknown error',
      });
    }
  }

  async notifyObservationAdded(params: {
    studentId: string;
    studentName: string;
    attemptId: string;
    noteId: string;
    assistanceLevel: string;
    educatorName?: string;
    actorUserId: string;
  }): Promise<void> {
    try {
      const recipients = await this.resolveRecipients(params.studentId, params.actorUserId);
      if (recipients.length === 0) return;

      const author = params.educatorName ?? 'An educator';
      const assistLabel = params.assistanceLevel.toLowerCase().replace(/_/g, ' ');
      await this.repo.createMany(
        recipients.map((userId) => ({
          userId,
          studentId: params.studentId,
          type: 'OBSERVATION_ADDED' as NotificationType,
          title: `New observation for ${params.studentName}`,
          body: `${author} logged an observation (${assistLabel}).`,
          href: `#reports:${params.studentId}`,
          entityType: 'REPORT',
          entityId: params.studentId,
          dedupeKey: `obs:${userId}:${params.noteId}`,
        })),
      );
    } catch (err) {
      logger.warn('notification_trigger_failed', {
        event: 'OBSERVATION_ADDED',
        error: err instanceof Error ? err.message : 'Unknown error',
      });
    }
  }

  async notifyAssignmentUpdated(params: {
    studentId: string;
    studentName: string;
    activityTitle: string;
    difficulty: string;
    assignmentId: string;
    action: 'ASSIGNED' | 'REMOVED';
    actorUserId: string;
  }): Promise<void> {
    try {
      const recipients = await this.resolveRecipients(params.studentId, params.actorUserId);
      if (recipients.length === 0) return;

      const title =
        params.action === 'ASSIGNED'
          ? `Assigned "${params.activityTitle}" to ${params.studentName}`
          : `Removed "${params.activityTitle}" from ${params.studentName}'s queue`;
      const body =
        params.action === 'ASSIGNED'
          ? `Difficulty: ${params.difficulty}. Ready to launch in the learner's activity queue.`
          : `The pending ${params.difficulty} assignment was removed from the queue.`;

      await this.repo.createMany(
        recipients.map((userId) => ({
          userId,
          studentId: params.studentId,
          type: 'ASSIGNMENT_UPDATED' as NotificationType,
          title,
          body,
          href: `#students:${params.studentId}`,
          entityType: 'STUDENT',
          entityId: params.studentId,
          dedupeKey: `assign:${params.action.toLowerCase()}:${userId}:${params.assignmentId}`,
        })),
      );
    } catch (err) {
      logger.warn('notification_trigger_failed', {
        event: 'ASSIGNMENT_UPDATED',
        error: err instanceof Error ? err.message : 'Unknown error',
      });
    }
  }

  async ensureWeeklyReportReady(params: {
    userId: string;
    week: string;
    completedCount: number;
    activeLearnersCount: number;
  }): Promise<void> {
    try {
      if (params.completedCount <= 0) return;
      const title = `Weekly report ready (${params.week})`;
      const body = `${params.completedCount} completed ${params.completedCount === 1 ? 'activity' : 'activities'} across ${params.activeLearnersCount} ${params.activeLearnersCount === 1 ? 'learner' : 'learners'} ready to print or export as PDF.`;

      // Database-enforced atomic deduplication so concurrent requests never double-insert or double-email.
      const { created } = await this.repo.createIfNotExistsByDedupeKey({
        userId: params.userId,
        type: 'WEEKLY_REPORT_READY',
        title,
        body,
        href: `#reports:week:${params.week}`,
        entityType: 'REPORT',
        entityId: params.week,
        dedupeKey: `weekly:${params.userId}:${params.week}`,
      });

      if (created) {
        scheduleBackground(this.trySendEmailMirror(params.userId, title, body));
      }
    } catch (err) {
      logger.warn('notification_trigger_failed', {
        event: 'WEEKLY_REPORT_READY',
        error: err instanceof Error ? err.message : 'Unknown error',
      });
    }
  }
}

export const notificationService = new NotificationService(new PrismaNotificationRepository());
