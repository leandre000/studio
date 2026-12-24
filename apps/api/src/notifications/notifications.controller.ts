import { Controller, Inject, Req } from '@nestjs/common';
import { NOTIFICATION_KINDS } from '@studio/shared';
import type { Request } from 'express';
import { z } from 'zod';
import { Endpoint } from '../endpoint.ts';
import { inputOf } from '../endpoint.guard.ts';
import { callerOf } from '../request-context.ts';
import { NotificationsService } from './notifications.service.ts';

const count = z.strictObject({ unread: z.int() });
const inbox = z.strictObject({
  unread: z.int(),
  /** The newest first, and no more than 50. */
  items: z.array(
    z.strictObject({
      id: z.uuid(),
      kind: z.enum(NOTIFICATION_KINDS),
      /** What the student called the evidence, or the module and the section. */
      title: z.string(),
      /** A page of the studio. */
      href: z.string(),
      isRead: z.boolean(),
      createdAt: z.iso.datetime(),
    }),
  ),
});
const readNow = z.strictObject({
  /** Only what is about this evidence, this section or this paper. With none, everything. */
  artifactId: z.uuid().optional(),
  sectionId: z.uuid().optional(),
  paperId: z.uuid().optional(),
});
const prefs = z.strictObject({
  /** Decisions and messages about evidence. */
  feedbackEmail: z.boolean(),
  /** Reviews that were given to you, and those that are due. */
  reviewsEmail: z.boolean(),
  /** For staff: every morning, what waits for you. */
  summaryEmail: z.boolean(),
});
const prefChanges = prefs.partial();

export type ReadNow = z.infer<typeof readNow>;
export type NotificationInbox = z.infer<typeof inbox>;
export type NotificationPrefs = z.infer<typeof prefs>;
export type NotificationPrefChanges = z.infer<typeof prefChanges>;

@Controller()
export class NotificationsController {
  readonly #notifications: NotificationsService;

  constructor(@Inject(NotificationsService) service: NotificationsService) {
    this.#notifications = service;
  }

  @Endpoint({
    method: 'GET',
    path: '/api/v1/notifications',
    summary: 'What is new for you',
    access: 'signed-in',
    response: inbox,
  })
  async list(@Req() request: Request): Promise<NotificationInbox> {
    return this.#notifications.list(callerOf(request).identity);
  }

  @Endpoint({
    method: 'GET',
    path: '/api/v1/notifications/unread',
    summary: 'How much of it you have not read, for the bell',
    access: 'signed-in',
    response: count,
  })
  async unread(@Req() request: Request): Promise<z.infer<typeof count>> {
    return { unread: await this.#notifications.countUnread(callerOf(request).identity) };
  }

  @Endpoint({
    method: 'POST',
    path: '/api/v1/notifications/read',
    summary: 'Mark what is new as read, all of it or what is about one piece of work',
    access: 'signed-in',
    body: readNow,
  })
  async read(@Req() request: Request): Promise<void> {
    await this.#notifications.markRead(
      callerOf(request).identity,
      inputOf(request, 'body', readNow),
    );
  }

  @Endpoint({
    method: 'GET',
    path: '/api/v1/notification-prefs',
    summary: 'What you are told by email as well',
    access: 'signed-in',
    response: prefs,
  })
  async prefs(@Req() request: Request): Promise<NotificationPrefs> {
    return this.#notifications.prefs(callerOf(request).identity);
  }

  @Endpoint({
    method: 'PATCH',
    path: '/api/v1/notification-prefs',
    summary: 'Change what you are told by email',
    access: 'signed-in',
    body: prefChanges,
  })
  async change(@Req() request: Request): Promise<void> {
    await this.#notifications.changePrefs(
      callerOf(request).identity,
      inputOf(request, 'body', prefChanges),
    );
  }
}
