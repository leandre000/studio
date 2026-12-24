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
  summaryEmail: boolean;
}

export const getNotifications = () =>
  callApi<{ unread: number; items: Notification[] }>('GET', '/notifications');

export const countUnread = async (): Promise<number> =>
  (await callApi<{ unread: number }>('GET', '/notifications/unread')).unread;

/** One piece of evidence, one section of a workbook, or one paper. */
export interface Work {
  artifactId?: string | undefined;
  sectionId?: string | undefined;
  paperId?: string | undefined;
}

/** Without `work`, everything. */
export const markRead = (work: Work = {}): Promise<void> =>
  callApi('POST', '/notifications/read', work);

export const getNotificationPrefs = () => callApi<NotificationPrefs>('GET', '/notification-prefs');

export const changeNotificationPrefs = (changes: Partial<NotificationPrefs>): Promise<void> =>
  callApi('PATCH', '/notification-prefs', changes);
