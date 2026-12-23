import { sql } from 'kysely';
import { writeAudit } from '../audit.ts';
import type { Database } from '../database.ts';
import { Problem } from '../problem.ts';
import type { Identity } from '../request-context.ts';
import type { Pulse, PulseCohorts } from './pulse.controller.ts';

interface WinRow {
  enrollment_id: string;
  outcome_id: string;
  first_name: string;
  course: string;
  outcome: string;
  verified_at: Date;
  is_mine: boolean;
  cheers: number;
  is_cheered: boolean;
}

/** Who sees what is decided in the database, in `pulse_wins` (FR-ENG-005). */
export class PulseService {
  readonly #database: Database;

  constructor(database: Database) {
    this.#database = database;
  }

  async read(identity: Identity): Promise<Pulse> {
    const { cohorts, choice, wins } = await this.#database.as(identity, async (trx) => ({
      cohorts: await trx
        .selectFrom('cohorts as h')
        .innerJoin('enrollments as e', 'e.cohort_id', 'h.id')
        .where('e.user_id', '=', identity.userId)
        .where('h.pulse_open', '=', true)
        .select('h.id')
        .execute(),
      choice: await trx
        .selectFrom('user_prefs')
        .where('user_id', '=', identity.userId)
        .select('pulse_opt_in')
        .executeTakeFirst(),
      wins: (await sql<WinRow>`SELECT * FROM pulse_wins()`.execute(trx)).rows,
    }));
    return {
      isOpen: cohorts.length > 0,
      isOn: choice?.pulse_opt_in ?? false,
      wins: wins.map((win) => ({
        enrollmentId: win.enrollment_id,
        outcomeId: win.outcome_id,
        firstName: win.first_name,
        course: win.course,
        outcome: win.outcome,
        verifiedAt: win.verified_at.toISOString(),
        isMine: win.is_mine,
        cheers: win.is_mine ? win.cheers : null,
        isCheered: win.is_cheered,
      })),
    };
  }

  async cheer(
    identity: Identity,
    {
      enrollmentId,
      outcomeId,
      cheers,
    }: { enrollmentId: string; outcomeId: string; cheers: boolean },
  ): Promise<void> {
    const { rows } = await this.#database.as(identity, (trx) =>
      sql<{ found: boolean }>`
        SELECT pulse_cheer(${enrollmentId}, ${outcomeId}, ${cheers}) AS found`.execute(trx),
    );
    if (!rows[0]?.found) throw new Problem('NOT_FOUND');
  }

  async cohorts(identity: Identity): Promise<PulseCohorts['cohorts']> {
    const isAdmin = identity.roles.includes('admin');
    const rows = await this.#database.as(identity, (trx) =>
      trx
        .selectFrom('cohorts as h')
        .where('h.is_sandbox', '=', false)
        .$if(!isAdmin, (query) =>
          query.where('h.id', 'in', (eb) =>
            eb
              .selectFrom('staff_cohorts')
              .where('staff_id', '=', identity.userId)
              .where('role', '=', 'course_lead')
              .select('cohort_id'),
          ),
        )
        .select(['h.id', 'h.name', 'h.pulse_open'])
        .orderBy('h.starts_on', 'desc')
        .orderBy('h.id')
        .execute(),
    );
    return rows.map(({ id, name, pulse_open: isOpen }) => ({ id, name, isOpen }));
  }

  async open(
    identity: Identity,
    id: string,
    isOpen: boolean,
    address: string | undefined,
  ): Promise<void> {
    await this.#database.as(identity, async (trx) => {
      const { rows } = await sql<{ changed: boolean | null }>`
        SELECT open_pulse(${id}, ${isOpen}) AS changed`.execute(trx);
      const changed = rows[0]?.changed ?? null;
      if (changed === null) throw new Problem('NOT_FOUND');
      if (!changed) return;
      await writeAudit(trx, {
        action: isOpen ? 'pulse.opened' : 'pulse.closed',
        actorId: identity.userId,
        target: { type: 'cohort', id },
        address,
      });
    });
  }
}
