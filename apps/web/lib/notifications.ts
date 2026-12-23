import type { NotificationKind } from '@studio/shared';
import { callApi } from './api.ts';

export interface Notification {
  id: string;
  kind: NotificationKind;
  title: string;
  href: string;
  isRead: boolean;
  createdAt: string;
}

export interface NotificationPrefs {
  feedbackEmail: boolean;
  reviewsEmail: boolean;
}

export const getNotifications = () =>
  callApi<{ unread: number; items: Notification[] }>('GET', '/notifications');

export const countUnread = async (): Promise<number> =>
  (await callApi<{ unread: number }>('GET', '/notifications/unread')).unread;

/** Without `artifactId`, everything. */
export const markRead = (artifactId?: string): Promise<void> =>
  callApi('POST', '/notifications/read', { ...(artifactId !== undefined && { artifactId }) });

export const getNotificationPrefs = () => callApi<NotificationPrefs>('GET', '/notification-prefs');

export const changeNotificationPrefs = (changes: Partial<NotificationPrefs>): Promise<void> =>
  callApi('PATCH', '/notification-prefs', changes);
