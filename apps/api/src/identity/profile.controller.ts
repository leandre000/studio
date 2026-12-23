import { Controller, Inject, Req } from '@nestjs/common';
import { THEMES } from '@studio/shared';
import type { Request } from 'express';
import { z } from 'zod';
import { writeAudit } from '../audit.ts';
import { Database } from '../database.ts';
import { Endpoint } from '../endpoint.ts';
import { inputOf } from '../endpoint.guard.ts';
import { callerOf } from '../request-context.ts';

const profile = z.strictObject({
  fullName: z.string().trim().min(1, 'Type your name').max(200).optional(),
  theme: z.enum(THEMES).optional(),
  calmMode: z.boolean().optional(),
  reduceEffects: z.boolean().optional(),
  dataSaver: z.boolean().optional(),
  /** Pulse shows a student's verified outcomes to their cohort only after this. */
  pulse: z.boolean().optional(),
  /** Both are off until somebody asks for them (FR-ENG-008). */
  sound: z.boolean().optional(),
  haptics: z.boolean().optional(),
  weeklyGoalWords: z.int().min(100).max(20_000).optional(),
});

/** What people may change about their own account without their password. */
@Controller()
export class ProfileController {
  readonly #database: Database;

  constructor(@Inject(Database) database: Database) {
    this.#database = database;
  }

  @Endpoint({
    method: 'PATCH',
    path: '/api/v1/me',
    summary: 'Change your own name, or how the studio looks for you',
    access: 'signed-in',
    body: profile,
  })
  async change(@Req() request: Request): Promise<void> {
    const change = inputOf(request, 'body', profile);
    const { fullName, theme, calmMode, reduceEffects, dataSaver, pulse, weeklyGoalWords } = change;
    const { sound, haptics } = change;
    const { identity } = callerOf(request);
    const { userId } = identity;
    await this.#database.as(identity, async (trx) => {
      if (fullName !== undefined) {
        await trx
          .updateTable('users')
          .set({ full_name: fullName })
          .where('id', '=', userId)
          .execute();
        await writeAudit(trx, {
          action: 'user.changed_own_name',
          actorId: userId,
          target: { type: 'user', id: userId },
          address: request.ip,
        });
      }
      const preferences = {
        ...(theme !== undefined && { theme }),
        ...(calmMode !== undefined && { calm_mode: calmMode }),
        ...(reduceEffects !== undefined && { reduce_effects: reduceEffects }),
        ...(dataSaver !== undefined && { data_saver: dataSaver }),
        ...(pulse !== undefined && { pulse_opt_in: pulse }),
        ...(sound !== undefined && { sound }),
        ...(haptics !== undefined && { haptics }),
        ...(weeklyGoalWords !== undefined && { weekly_goal_words: weeklyGoalWords }),
      };
      if (Object.keys(preferences).length === 0) return;
      await trx
        .insertInto('user_prefs')
        .values({ user_id: userId, ...preferences })
        .onConflict((conflict) => conflict.column('user_id').doUpdateSet(preferences))
        .execute();
    });
  }
}
