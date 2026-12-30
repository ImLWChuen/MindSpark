/**
 * server/src/service/notification_service
 * Responsibility: Persistent, authorization-scoped educator/admin notifications with
 * atomic deduplication, revocation cleanup, and preference-aware Gmail/SMTP email delivery
 * (sent from mindspark.usm.support@gmail.com).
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
  type UserEmailSettings,
} from '@data/repositories/notification.repositories.js';
import { config } from '@infra/configuration/index.js';
import {
  buildMindSparkEmailHtml,
  getEmailSenderAddress,
  isEmailDeliveryConfigured,
  sendEmail,
} from '@infra/configuration/email.js';
import { NotFoundError } from '@infra/error_handling/index.js';
import { logger } from '@infra/logging_audit/index.js';

export const NOTIFICATION_SERVICE_PACKAGE = 'service.notification_service';

export interface NotificationDeliveryOptions {
  /** Optional email mirror; respects user email notification preferences. */
  sendEmailCopy?: boolean;
}

function scheduleBackground(task: Promise<void>): void {
  const safeTask = task.catch(() => {
    // Already logged inside delivery helpers; never emit unhandledRejection
  });
  try {
    waitUntil(safeTask);
  } catch {
    // Outside Vercel runtime, the promise runs cleanly in the current event loop
    void safeTask;
  }
}

function isEventEmailEnabled(user: UserEmailSettings, type: NotificationType): boolean {
  if (!user.emailNotificationsEnabled) return false;
  switch (type) {
    case 'SESSION_COMPLETED':
      return user.emailSessionCompleted;
    case 'REWARD_UNLOCKED':
      return user.emailRewardUnlocked;
    case 'OBSERVATION_ADDED':
      return user.emailObservationAdded;
    case 'ASSIGNMENT_UPDATED':
      return user.emailAssignmentUpdated;
    case 'WEEKLY_REPORT_READY':
      return user.emailWeeklyReportReady;
  }
}

function buildAppLink(): string {
  return config.CLIENT_ORIGIN.replace(/\/+$/, '');
}

export class NotificationService {
  private readonly weeklyReportChecks = new Map<
    string,
    { expiresAt: number; pending?: Promise<void> }
  >();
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

  getEmailDeliveryStatus(): { configured: boolean; sender: string } {
    return {
      configured: isEmailDeliveryConfigured(),
      sender: getEmailSenderAddress(),
    };
  }

  async sendTestEmail(
    userId: string,
  ): Promise<{ delivered: boolean; recipientEmail: string; sender: string; message: string }> {
    const recipient = await this.repo.findUserEmail(userId);
    if (!recipient?.email) {
      throw new NotFoundError('User account not found.');
    }
    const sender = getEmailSenderAddress();
    if (!isEmailDeliveryConfigured()) {
      return {
        delivered: false,
        recipientEmail: recipient.email,
        sender,
        message:
          'Email preferences are saved. Live delivery from mindspark.usm.support@gmail.com will activate once SMTP_PASS (Gmail App Password) is configured on the server.',
      };
    }

    const title = 'Test email notification from MindSpark';
    const body =
      'This confirms that your MindSpark teacher email notifications are configured and delivering properly from mindspark.usm.support@gmail.com.';
    await sendEmail({
      to: recipient.email,
      subject: `MindSpark — ${title}`,
      text: `Hi ${recipient.fullName},\n\n${body}\n\nOpen MindSpark: ${buildAppLink()}\n`,
      html: buildMindSparkEmailHtml({
        recipientName: recipient.fullName,
        title,
        body,
        ctaLabel: 'Open MindSpark',
        ctaUrl: buildAppLink(),
      }),
    });

    return {
      delivered: true,
      recipientEmail: recipient.email,
      sender,
      message: `Test email sent to ${recipient.email}.`,
    };
  }

  async notifyUser(
    input: CreateNotificationInput,
    options: NotificationDeliveryOptions = {},
  ): Promise<AppNotification> {
    const created = await this.repo.create(input);

    if (options.sendEmailCopy) {
      scheduleBackground(
        this.dispatchEventEmails([input.userId], input.type, input.title, input.body),
      );
    }

    return created;
  }

  private async dispatchEventEmails(
    userIds: string[],
    type: NotificationType,
    title: string,
    body: string,
    ctaLabel = 'Open MindSpark',
  ): Promise<void> {
    if (userIds.length === 0 || !isEmailDeliveryConfigured()) return;
    try {
      const recipients = await this.repo.findUsersEmailSettings(userIds);
      const appUrl = buildAppLink();
      for (const recipient of recipients) {
        if (!recipient.email || !isEventEmailEnabled(recipient, type)) {
          continue;
        }
        try {
          await sendEmail({
            to: recipient.email,
            subject: `MindSpark — ${title}`,
            text: `Hi ${recipient.fullName},\n\n${title}\n\n${body}\n\nOpen MindSpark: ${appUrl}\n`,
            html: buildMindSparkEmailHtml({
              recipientName: recipient.fullName,
              title,
              body,
              ctaLabel,
              ctaUrl: appUrl,
            }),
          });
        } catch (err) {
          logger.warn('notification_email_delivery_failed', {
            userId: recipient.id,
            type,
            error: err instanceof Error ? err.message : 'Unknown email error',
          });
        }
      }
    } catch (err) {
      logger.warn('notification_email_batch_failed', {
        type,
        error: err instanceof Error ? err.message : 'Unknown email error',
      });
    }
  }

  async notifyEducatorApproved(params: {
    userId: string;
    email: string;
    fullName: string;
  }): Promise<void> {
    if (!isEmailDeliveryConfigured()) return;
    const title = 'Your MindSpark educator account is approved';
    const body =
      'A PPDK USM centre administrator has approved your MindSpark account. You can now sign in with your email, password, or linked Google account to manage assigned learners and launch sessions.';
    const appUrl = buildAppLink();
    scheduleBackground(
      sendEmail({
        to: params.email,
        subject: `MindSpark — ${title}`,
        text: `Hi ${params.fullName},\n\n${body}\n\nSign in to MindSpark: ${appUrl}\n`,
        html: buildMindSparkEmailHtml({
          recipientName: params.fullName,
          title,
          body,
          ctaLabel: 'Sign in to MindSpark',
          ctaUrl: appUrl,
          footerNote: 'This is an account status notification from PPDK USM MindSpark.',
        }),
      })
        .then(() => undefined)
        .catch((err) => {
          logger.warn('educator_approval_email_failed', {
            userId: params.userId,
            error: err instanceof Error ? err.message : 'Unknown email error',
          });
        }),
    );
  }

  async notifyStudentAssigned(params: {
    educatorId: string;
    studentId: string;
    studentName: string;
  }): Promise<void> {
    try {
      const title = `New learner assigned: ${params.studentName}`;
      const body = `You have been granted educator access to ${params.studentName}. Open Learners to review sensory preferences and assign activities.`;
      await this.repo.create({
        userId: params.educatorId,
        studentId: params.studentId,
        type: 'ASSIGNMENT_UPDATED',
        title,
        body,
        href: `#students:${params.studentId}`,
        entityType: 'STUDENT',
        entityId: params.studentId,
      });
      scheduleBackground(
        this.dispatchEventEmails(
          [params.educatorId],
          'ASSIGNMENT_UPDATED',
          title,
          body,
          'View learner profile',
        ),
      );
    } catch (err) {
      logger.warn('notification_trigger_failed', {
        event: 'STUDENT_ASSIGNED',
        error: err instanceof Error ? err.message : 'Unknown error',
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
      const title = `${params.studentName} completed ${params.activityTitle}`;
      const body = `Score: ${rounded}% accuracy. Open the progress report to review or add an observation.`;

      await this.repo.createMany(
        recipients.map((userId) => ({
          userId,
          studentId: params.studentId,
          type: 'SESSION_COMPLETED' as NotificationType,
          title,
          body,
          href: `#reports:${params.studentId}`,
          entityType: 'REPORT',
          entityId: params.studentId,
          dedupeKey: `session:${userId}:${params.attemptId}`,
        })),
      );

      scheduleBackground(
        this.dispatchEventEmails(
          recipients,
          'SESSION_COMPLETED',
          title,
          body,
          'View progress report',
        ),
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

      // Email teachers on meaningful sticker milestones (avoid noisy per-star emails)
      if (stickerNames.length > 0) {
        scheduleBackground(
          this.dispatchEventEmails(
            recipients,
            'REWARD_UNLOCKED',
            title,
            body,
            'View learner progress',
          ),
        );
      }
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
      const title = `New observation for ${params.studentName}`;
      const body = `${author} logged an observation (${assistLabel}).`;

      await this.repo.createMany(
        recipients.map((userId) => ({
          userId,
          studentId: params.studentId,
          type: 'OBSERVATION_ADDED' as NotificationType,
          title,
          body,
          href: `#reports:${params.studentId}`,
          entityType: 'REPORT',
          entityId: params.studentId,
          dedupeKey: `obs:${userId}:${params.noteId}`,
        })),
      );

      // Email other assigned educators (avoid emailing the educator who just wrote the note)
      const emailRecipients = recipients.filter((id) => id !== params.actorUserId);
      if (emailRecipients.length > 0) {
        scheduleBackground(
          this.dispatchEventEmails(
            emailRecipients,
            'OBSERVATION_ADDED',
            title,
            body,
            'Read observation',
          ),
        );
      }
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

      // Email other assigned educators (e.g. admin or co-teacher updating a learner's queue)
      const emailRecipients = recipients.filter((id) => id !== params.actorUserId);
      if (emailRecipients.length > 0) {
        scheduleBackground(
          this.dispatchEventEmails(
            emailRecipients,
            'ASSIGNMENT_UPDATED',
            title,
            body,
            'Open learner queue',
          ),
        );
      }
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
    const cacheKey = `${params.userId}:${params.week}`;
    const cached = this.weeklyReportChecks.get(cacheKey);
    if (cached?.pending) return cached.pending;
    if (cached && cached.expiresAt > Date.now()) return;

    const pending = this.createWeeklyReportReady(params);
    this.weeklyReportChecks.set(cacheKey, { expiresAt: 0, pending });
    try {
      await pending;
    } finally {
      this.weeklyReportChecks.set(cacheKey, { expiresAt: Date.now() + 10 * 60_000 });
      if (this.weeklyReportChecks.size > 500) {
        for (const [key, value] of this.weeklyReportChecks) {
          if (value.expiresAt && value.expiresAt <= Date.now()) this.weeklyReportChecks.delete(key);
        }
      }
    }
  }

  private async createWeeklyReportReady(params: {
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
        scheduleBackground(
          this.dispatchEventEmails(
            [params.userId],
            'WEEKLY_REPORT_READY',
            title,
            body,
            'Open weekly report',
          ),
        );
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
