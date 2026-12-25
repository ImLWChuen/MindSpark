export type NotificationType =
  | 'SESSION_COMPLETED'
  | 'REWARD_UNLOCKED'
  | 'OBSERVATION_ADDED'
  | 'ASSIGNMENT_UPDATED'
  | 'WEEKLY_REPORT_READY';

export type NotificationEntityType =
  'STUDENT' | 'ACTIVITY' | 'ATTEMPT' | 'ASSIGNMENT' | 'REPORT' | 'NOTE';

export interface AppNotification {
  id: string;
  userId: string;
  type: NotificationType;
  title: string;
  body: string;
  href?: string;
  entityType?: NotificationEntityType;
  entityId?: string;
  readAt?: string | null;
  createdAt: string;
}

export interface ListNotificationsResponse {
  notifications: AppNotification[];
  unreadCount: number;
  total: number;
  hasMore: boolean;
  nextCursor?: string;
}

export interface UnreadCountResponse {
  unreadCount: number;
}

export interface MarkNotificationReadResponse {
  notification: AppNotification;
  unreadCount: number;
}

export interface MarkAllNotificationsReadResponse {
  updatedCount: number;
  unreadCount: number;
}
