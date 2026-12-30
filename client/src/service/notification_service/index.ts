/**
 * client/src/service/notification_service
 * Responsibility: Fetches, polls, and updates authorization-scoped staff notifications.
 */
import type {
  ListNotificationsResponse,
  MarkAllNotificationsReadResponse,
  MarkNotificationReadResponse,
  NotificationType,
  UnreadCountResponse,
} from '@shared/types/notification.types.js';
import { apiFetch } from '@infra/authentication/index.js';

export const CLIENT_NOTIFICATION_SERVICE_PACKAGE = 'service.notification_service';

export const notificationService = {
  async list(options?: {
    unreadOnly?: boolean;
    type?: NotificationType;
    limit?: number;
    cursor?: string;
  }): Promise<ListNotificationsResponse> {
    const params = new URLSearchParams();
    if (options?.unreadOnly) params.set('unreadOnly', 'true');
    if (options?.type) params.set('type', options.type);
    if (options?.limit) params.set('limit', String(options.limit));
    if (options?.cursor) params.set('cursor', options.cursor);
    const qs = params.toString();
    return apiFetch<ListNotificationsResponse>(`/notifications${qs ? `?${qs}` : ''}`);
  },

  async getUnreadCount(signal?: AbortSignal): Promise<number> {
    const res = await apiFetch<UnreadCountResponse>('/notifications/unread-count', { signal });
    return typeof res?.unreadCount === 'number' ? res.unreadCount : 0;
  },

  async markRead(notificationId: string): Promise<MarkNotificationReadResponse> {
    return apiFetch<MarkNotificationReadResponse>(
      `/notifications/${encodeURIComponent(notificationId)}/read`,
      { method: 'PATCH' },
    );
  },

  async markAllRead(): Promise<MarkAllNotificationsReadResponse> {
    return apiFetch<MarkAllNotificationsReadResponse>('/notifications/read-all', {
      method: 'POST',
    });
  },

  async getEmailStatus(): Promise<{ configured: boolean; sender: string }> {
    return apiFetch<{ configured: boolean; sender: string }>('/notifications/email-status');
  },

  async sendTestEmail(): Promise<{
    delivered: boolean;
    recipientEmail: string;
    sender: string;
    message: string;
  }> {
    return apiFetch<{
      delivered: boolean;
      recipientEmail: string;
      sender: string;
      message: string;
    }>('/notifications/test-email', {
      method: 'POST',
    });
  },
};
