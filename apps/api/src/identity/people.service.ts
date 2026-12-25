import type { DB } from '@studio/db';
import type { CourseCode, Role } from '@studio/shared';
import { sql, type Transaction } from 'kysely';
import { writeAudit } from '../audit.ts';
import {
  cohortOrProblem,
  expectCourse,
  isCohortStaffRole,
  joinCourses,
  joinStaff,
} from '../cohorts/members.ts';
import type { Database } from '../database.ts';
import { newId } from '../ids.ts';
import { queueEmail } from '../outbox.ts';
import { Problem } from '../problem.ts';
import type { Identity } from '../request-context.ts';
import type { SecretBox } from '../secret-box.ts';
import { deadLink, linkTo } from './links.ts';
import { readPeople, type NewPerson } from './people-list.ts';
import { hashToken, newToken } from './tokens.ts';

export type UserStatus = 'invited' | 'active' | 'locked' | 'deactivated';

export interface Person {
  id: string;
  email: string;
  fullName: string;
  roles: Role[];
  status: UserStatus;
  mfaEnabled: boolean;
  lastLoginAt: string | null;
  /** Where they study or look after students. */
  cohorts: { id: string; name: string }[];
  courses: { code: CourseCode; cohortId: string }[];
}

export interface PersonChange {
  fullName?: string | undefined;
  roles?: Role[] | undefined;
  active?: boolean | undefined;
  /** Used only once the person opens the link sent to it. */
  email?: string | undefined;
}

/** One link, for one person, that works once. */
export interface HandedLink {
  userId: string;
  fullName: string;
  /** An invitation works for 48 hours, and a link for a new password for 30 minutes. */
  kind: 'invitation' | 'password';
  link: string;
}

/** As many as one list can invite. */
const MOST_LINKS = 200;

const takenEmail = () =>
  new Problem('VALIDATION_FAILED', {
    errors: [{ field: 'body.email', message: 'This address already has an account' }],
  });

/** Acts before there is anybody. */
const INSTALLER: Identity = { userId: '', roles: ['admin'] };

/** Accounts as administrators manage them, and changing an email address (FR-ADM-003). */
export class PeopleService {
  readonly #database: Database;
  readonly #box: SecretBox;
  readonly #appOrigin: string;

  constructor(parts: { database: Database; box: SecretBox; appOrigin: string }) {
    this.#database = parts.database;
    this.#box = parts.box;
    this.#appOrigin = parts.appOrigin;
  }

  async list(
    admin: Identity,
    filter: {
      after?: string | undefined;
      limit: number;
      status?: UserStatus | undefined;
      search?: string | undefined;
    },
  ): Promise<{ people: Person[]; next: string | null }> {
    const rows = await this.#database.as(admin, (trx) =>
      trx
        .selectFrom('users')
        .select(['id', 'email', 'full_name', 'status', 'mfa_enabled', 'last_login_at'])
        .select(
          sql<Role[]>`ARRAY(SELECT role FROM user_roles WHERE user_id = users.id ORDER BY role)`.as(
            'roles',
          ),
        )
        .select([
          sql<Person['cohorts']>`ARRAY(
            SELECT json_build_object('id', h.id, 'name', h.name) FROM cohorts h
             WHERE NOT h.is_sandbox
               AND (h.id IN (SELECT cohort_id FROM enrollments WHERE user_id = users.id)
                 OR h.id IN (SELECT cohort_id FROM staff_cohorts WHERE staff_id = users.id))
             ORDER BY h.starts_on DESC, h.id)`.as('cohorts'),
          sql<Person['courses']>`ARRAY(
            SELECT json_build_object('code', c.code, 'cohortId', e.cohort_id)
              FROM enrollments e JOIN course_versions v ON v.id = e.course_version_id
              JOIN courses c ON c.id = v.course_id
             WHERE e.user_id = users.id ORDER BY c.sequence_no)`.as('courses'),
        ])
        .where('deleted_at', 'is', null)
        .$if(filter.after !== undefined, (query) => query.where('id', '>', filter.after ?? ''))
        .$if(filter.status !== undefined, (query) =>
          query.where('status', '=', filter.status ?? ''),
        )
        .$if(filter.search !== undefined, (query) =>
          query.where(
            sql<boolean>`position(lower(${filter.search}) IN lower(full_name || ' ' || email)) > 0`,
          ),
        )
        .orderBy('id')
        // One more than asked for shows whether there is another page.
        .limit(filter.limit + 1)
        .execute(),
    );
    const page = rows.slice(0, filter.limit);
    return {
      people: page.map((row) => ({
        id: row.id,
        email: row.email,
        fullName: row.full_name,
        roles: row.roles,
        status: row.status as UserStatus,
        mfaEnabled: row.mfa_enabled,
        lastLoginAt: row.last_login_at?.toISOString() ?? null,
        cohorts: row.cohorts,
        courses: row.courses,
      })),
      next: rows.length > page.length ? (page.at(-1)?.id ?? null) : null,
    };
  }

  /** Creates an account, gives it a place in a cohort, and queues its invitation. */
  async invite(
    admin: Identity,
    person: NewPerson,
    cohortId: string | undefined,
    address: string | undefined,
  ): Promise<string> {
    try {
      return await this.#database.as(admin, async (trx) => {
        if (cohortId) {
          expectCourse(person);
          await cohortOrProblem(trx, cohortId);
        }
        return this.#inviteTo(trx, admin, person, cohortId, address);
      });
    } catch (error) {
      if (isTakenEmail(error)) throw takenEmail();
      throw error;
    }
  }

  /** Invites everyone in a CSV file, or nobody if one line of it is wrong (FR-ADM-004). */
  async inviteList(
    admin: Identity,
    csv: string,
    cohortId: string | undefined,
    address: string | undefined,
  ): Promise<number> {
    const { people, problems } = readPeople(csv, cohortId !== undefined);
    if (problems.length > 0) throw new Problem('VALIDATION_FAILED', { errors: problems });
    await this.#database.as(admin, async (trx) => {
      if (cohortId) await cohortOrProblem(trx, cohortId);
      const taken = await trx
        .selectFrom('users')
        .select('email')
        .where(
          'email',
          'in',
          people.map(({ email }) => email),
        )
        .execute();
      if (taken.length > 0) {
        throw new Problem('VALIDATION_FAILED', {
          errors: taken.map(({ email }) => ({
            field: `body.csv.${email}`,
            message: `${email} already has an account`,
          })),
        });
      }
      for (const person of people) await this.#inviteTo(trx, admin, person, cohortId, address);
    });
    return people.length;
  }

  async #inviteTo(
    trx: Transaction<DB>,
    admin: Identity,
    person: NewPerson,
    cohortId: string | undefined,
    address: string | undefined,
  ): Promise<string> {
    const { id } = await this.#createAccount(trx, admin, person, address, true);
    if (cohortId) {
      if (person.roles.includes('student')) await joinCourses(trx, id, cohortId, person.courses);
      const places = person.roles.filter(isCohortStaffRole).map((role) => ({ id, role }));
      await joinStaff(trx, cohortId, places, admin.userId);
    }
    return id;
  }

  /**
   * For a new installation. The link is returned, not emailed, for whoever runs the
   * command. Refuses once there is an administrator.
   */
  async inviteFirstAdmin(person: { email: string; fullName: string }): Promise<string> {
    const exists = await this.#database.as(INSTALLER, (trx) =>
      trx.selectFrom('user_roles').select('user_id').where('role', '=', 'admin').executeTakeFirst(),
    );
    if (exists) throw new Error('There is already an administrator, who can invite others');
    const { link } = await this.#database.as(INSTALLER, (trx) =>
      this.#createAccount(trx, INSTALLER, { ...person, roles: ['admin'] }, undefined, false),
    );
    return link;
  }

  /**
   * For a new installation nobody can run commands on. Emails the invitation, and a new one
   * at a later start if it expired unused. Does nothing once there is an administrator.
   */
  async ensureFirstAdmin(person: { email: string; fullName: string }): Promise<void> {
    const { rows } = await this.#database.as(INSTALLER, (trx) =>
      sql<{ id: string; waiting: boolean }>`
        SELECT u.id,
               u.status <> 'invited' OR EXISTS (
                 SELECT FROM invitations i WHERE i.user_id = u.id AND i.expires_at > now()
                                             AND i.revoked_at IS NULL) AS waiting
          FROM users u JOIN user_roles r ON r.user_id = u.id
         WHERE r.role = 'admin'`.execute(trx),
    );
    const [first] = rows;
    if (!first) {
      await this.#database.as(INSTALLER, (trx) =>
        this.#createAccount(trx, INSTALLER, { ...person, roles: ['admin'] }, undefined, true),
      );
    } else if (rows.length === 1 && !first.waiting) {
      await this.renewInvitation(INSTALLER, first.id, undefined);
    }
  }

  async #createAccount(
    trx: Transaction<DB>,
    admin: Identity,
    person: { email: string; fullName: string; roles: Role[] },
    address: string | undefined,
    sendEmail: boolean,
  ): Promise<{ id: string; link: string }> {
    const { token, hash } = newToken();
    const id = newId();
    const link = linkTo(this.#appOrigin, 'invitation', token);
    await sql`SELECT auth_invite_user(${id}, ${person.email}, ${person.fullName},
      ${person.roles}, ${newId()}, ${hash})`.execute(trx);
    if (sendEmail) {
      await queueEmail(trx, this.#box, { userId: id, template: 'invitation', data: { link } });
    }
    await writeAudit(trx, {
      action: 'users.invited',
      actorId: admin.userId || null,
      target: { type: 'user', id },
      detail: { roles: person.roles },
      address,
    });
    return { id, link };
  }

  async renewInvitation(
    admin: Identity,
    userId: string,
    address: string | undefined,
  ): Promise<void> {
    const { token, hash } = newToken();
    await this.#database.as(admin, async (trx) => {
      const { rows } = await sql<{ renewed: boolean }>`
        SELECT auth_renew_invitation(${userId}, ${newId()}, ${hash}) AS renewed`.execute(trx);
      if (!rows[0]?.renewed) throw new Problem('NOT_FOUND');
      await queueEmail(trx, this.#box, {
        userId,
        template: 'invitation',
        data: { link: linkTo(this.#appOrigin, 'invitation', token) },
      });
      await writeAudit(trx, {
        action: 'users.invited_again',
        actorId: admin.userId || null,
        target: { type: 'user', id: userId },
        address,
      });
    });
  }

  /**
   * Links that an administrator hands over themselves, for people whom an email does not reach.
   * Each is new, so the one before it stops working, also the one in an email.
   */
  async linksFor(
    admin: Identity,
    who: { userId: string } | { cohortId: string },
    address: string | undefined,
  ): Promise<HandedLink[]> {
    return this.#database.as(admin, async (trx) => {
      if ('cohortId' in who) await cohortOrProblem(trx, who.cohortId);
      const people = await trx
        .selectFrom('users')
        .select(['id', 'email', 'full_name', 'status'])
        .where('deleted_at', 'is', null)
        .where((is) =>
          'userId' in who
            ? is.and([is('id', '=', who.userId), is('status', 'in', ['invited', 'active'])])
            : is.and([
                is('status', '=', 'invited'),
                sql<boolean>`(id IN (SELECT user_id FROM enrollments WHERE cohort_id = ${who.cohortId})
                  OR id IN (SELECT staff_id FROM staff_cohorts WHERE cohort_id = ${who.cohortId}))`,
              ]),
        )
        .orderBy('full_name')
        .limit(MOST_LINKS)
        .execute();
      if ('userId' in who && people.length === 0) throw new Problem('NOT_FOUND');
      const links: HandedLink[] = [];
      for (const { id, email, full_name: fullName, status } of people) {
        const { token, hash } = newToken();
        const kind = status === 'invited' ? 'invitation' : 'password';
        const { rows } =
          kind === 'invitation'
            ? await sql<{ made: boolean }>`
                SELECT auth_renew_invitation(${id}, ${newId()}, ${hash}) AS made`.execute(trx)
            : await sql<{ made: boolean }>`
                SELECT auth_start_reset(${newId()}, ${email}, ${hash}) IS NOT NULL AS made
              `.execute(trx);
        // Somebody accepted their invitation a moment ago.
        if (!rows[0]?.made) continue;
        await writeAudit(trx, {
          action: 'users.link_given',
          actorId: admin.userId,
          target: { type: 'user', id },
          detail: { kind },
          address,
        });
        const page = kind === 'invitation' ? 'invitation' : 'new-password';
        links.push({ userId: id, fullName, kind, link: linkTo(this.#appOrigin, page, token) });
      }
      return links;
    });
  }

  async change(
    admin: Identity,
    userId: string,
    change: PersonChange,
    address: string | undefined,
  ): Promise<void> {
    const { fullName, roles, active, email } = change;
    // This also means there is always an administrator left.
    if (userId === admin.userId && (roles !== undefined || active !== undefined)) {
      throw new Problem('FORBIDDEN', {
        detail: 'Ask another administrator to change your own role or access',
      });
    }
    await this.#database.as(admin, async (trx) => {
      // One at a time, so two administrators cannot remove each other at once.
      await sql`SELECT pg_advisory_xact_lock(hashtext('studio_people'))`.execute(trx);
      const { rows } = await sql<{ allowed: boolean }>`
        SELECT EXISTS (SELECT FROM users JOIN user_roles ON user_id = id
                        WHERE id = ${admin.userId} AND role = 'admin' AND status = 'active') AS allowed
      `.execute(trx);
      if (!rows[0]?.allowed) throw new Problem('FORBIDDEN');

      const person = await trx
        .selectFrom('users')
        .select('id')
        .where('id', '=', userId)
        .where('deleted_at', 'is', null)
        .executeTakeFirst();
      if (!person) throw new Problem('NOT_FOUND');
      const audit = (action: string, detail = {}) =>
        writeAudit(trx, {
          action,
          actorId: admin.userId,
          target: { type: 'user', id: userId },
          detail,
          address,
        });

      if (fullName !== undefined) {
        await trx
          .updateTable('users')
          .set({ full_name: fullName })
          .where('id', '=', userId)
          .execute();
        await audit('users.renamed');
      }
      if (roles !== undefined) {
        const before = await trx
          .deleteFrom('user_roles')
          .where('user_id', '=', userId)
          .returning('role')
          .execute();
        await trx
          .insertInto('user_roles')
          .values(roles.map((role) => ({ user_id: userId, role, granted_by: admin.userId })))
          .execute();
        // So that the role, if it comes back one day, does not bring back old cohorts.
        const lost = ['reviewer', 'course_lead'].filter(
          (role) => !roles.some((kept) => kept === role),
        );
        if (lost.length > 0) {
          await trx
            .deleteFrom('staff_cohorts')
            .where('staff_id', '=', userId)
            .where('role', 'in', lost)
            .execute();
        }
        // A session keeps no more and no less than the roles it started with (TDB 5.2).
        await trx
          .updateTable('sessions')
          .set({ revoked_at: sql`now()` })
          .where('user_id', '=', userId)
          .where('revoked_at', 'is', null)
          .execute();
        await audit('users.roles_changed', { from: before.map((row) => row.role), to: roles });
      }
      if (active !== undefined) {
        const { rows: changed } = await sql<{ changed: boolean }>`
          SELECT auth_set_active(${userId}, ${active}) AS changed`.execute(trx);
        if (changed[0]?.changed) await audit(active ? 'users.reactivated' : 'users.deactivated');
      }
      if (email !== undefined) {
        const outcome = await this.#startEmailChange(trx, admin.userId, userId, email, address);
        if (outcome === 'taken') throw takenEmail();
        if (outcome === 'missing') {
          throw new Problem('VALIDATION_FAILED', {
            errors: [{ field: 'body.email', message: 'This account is not active yet' }],
          });
        }
      }
    });
  }

  /** Someone changing their own address. Says nothing if the new one is already in use. */
  async changeOwnEmail(
    identity: Identity,
    email: string,
    address: string | undefined,
  ): Promise<void> {
    await this.#database.as(identity, (trx) =>
      this.#startEmailChange(trx, identity.userId, identity.userId, email, address),
    );
  }

  async #startEmailChange(
    trx: Transaction<DB>,
    actorId: string,
    userId: string,
    email: string,
    address: string | undefined,
  ): Promise<string | undefined> {
    const { token, hash } = newToken();
    const { rows } = await sql<{ outcome: string }>`
      SELECT auth_start_email_change(${newId()}, ${userId}, ${email}, ${hash}) AS outcome
    `.execute(trx);
    const outcome = rows[0]?.outcome;
    if (outcome !== 'started') return outcome;
    await queueEmail(trx, this.#box, {
      userId,
      template: 'email_change',
      data: { to: email, link: linkTo(this.#appOrigin, 'verify-email', token) },
    });
    await writeAudit(trx, {
      action: 'users.email_change_requested',
      actorId,
      target: { type: 'user', id: userId },
      address,
    });
    return outcome;
  }

  async finishEmailChange(token: string, address: string | undefined): Promise<void> {
    await this.#database.as(null, async (trx) => {
      const { rows } = await sql<{ user_id: string; old_email: string }>`
        SELECT * FROM auth_finish_email_change(${hashToken(token)})`.execute(trx);
      const [changed] = rows;
      if (!changed) throw deadLink();
      // To the old address, in case the change was not the person's doing.
      await queueEmail(trx, this.#box, {
        userId: changed.user_id,
        template: 'email_changed',
        data: { to: changed.old_email },
      });
      await writeAudit(trx, {
        action: 'users.email_changed',
        actorId: null,
        target: { type: 'user', id: changed.user_id },
        address,
      });
    });
  }
}

const isTakenEmail = (error: unknown): boolean =>
  error instanceof Error && 'constraint' in error && error.constraint === 'users_email_key';
