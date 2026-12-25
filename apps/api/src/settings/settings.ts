import type { DB } from '@studio/db';
import {
  DEFAULT_SETTINGS,
  EDITABLE_EMAILS,
  MAX_RESOURCE_MB,
  type StudioSettings,
} from '@studio/shared';
import type { Transaction } from 'kysely';
import { z } from 'zod';

const whole = (least: number, most: number) =>
  z.int('Write a whole number').min(least, `At least ${least}`).max(most, `At most ${most}`);

const steps = z
  .strictObject({ talk: whole(1, 365), atRisk: whole(1, 365) })
  .refine(({ talk, atRisk }) => atRisk >= talk, {
    path: ['atRisk'],
    error: 'This cannot come before the talk',
  });

const emailWording = z.strictObject({
  subject: z
    .string()
    .trim()
    .min(1, 'Write a subject')
    .max(150)
    .regex(/^[^\r\n]*$/, 'A subject has one line'),
  text: z.string().trim().min(1, 'Write a text').max(2_000),
});
/** Only these work has a name that can be filled in. */
const NAMED = new Set(['new_feedback', 'revision_requested', 'evidence_verified']);

export const studioSettings = z.strictObject({
  review: z.strictObject({
    targetHours: whole(1, 336),
    warnPercent: whole(10, 100),
    pauseWeekends: z.boolean(),
  }),
  health: z.strictObject({
    quietDays: steps,
    lateDays: steps,
    oldRequestDays: whole(1, 365),
    oldRequests: steps,
  }),
  files: z.strictObject({
    evidenceMb: whole(1, 25),
    resourceMb: whole(1, MAX_RESOURCE_MB),
    studentMb: whole(1, 10_000),
    studioMb: whole(100, 1_000_000),
  }),
  emails: z.partialRecord(z.enum(EDITABLE_EMAILS), emailWording).superRefine((emails, context) => {
    for (const [name, wording] of Object.entries(emails)) {
      const places = `${wording.subject} ${wording.text}`.match(/\{[^}]*\}/g) ?? [];
      const unknown = places.find((place) => place !== '{title}' || !NAMED.has(name));
      if (unknown) {
        context.addIssue({
          code: 'custom',
          path: [name, 'text'],
          message: `${unknown} cannot be filled in here`,
        });
      }
    }
  }),
});

/** Where each part is kept. */
const KEYS = {
  'sla.target_hours': studioSettings.shape.review.shape.targetHours,
  'sla.warn_percent': studioSettings.shape.review.shape.warnPercent,
  'sla.pause_weekends': studioSettings.shape.review.shape.pauseWeekends,
  'health.rules': studioSettings.shape.health,
  'evidence.max_mb': studioSettings.shape.files.shape.evidenceMb,
  'resources.max_mb_staff': studioSettings.shape.files.shape.resourceMb,
  'files.max_mb_student': studioSettings.shape.files.shape.studentMb,
  'files.max_mb_studio': studioSettings.shape.files.shape.studioMb,
  'email.wording': studioSettings.shape.emails,
};
type Key = keyof typeof KEYS;

export const rowsOf = ({ review, health, files, emails }: StudioSettings) =>
  ({
    'sla.target_hours': review.targetHours,
    'sla.warn_percent': review.warnPercent,
    'sla.pause_weekends': review.pauseWeekends,
    'health.rules': health,
    'evidence.max_mb': files.evidenceMb,
    'resources.max_mb_staff': files.resourceMb,
    'files.max_mb_student': files.studentMb,
    'files.max_mb_studio': files.studioMb,
    'email.wording': emails,
  }) satisfies Record<Key, unknown>;

/** The settings now. Whatever is missing, or makes no sense, is as if nobody had changed it. */
export async function settingsIn(trx: Transaction<DB>): Promise<StudioSettings> {
  const rows = await trx
    .selectFrom('settings')
    .where('key', 'in', Object.keys(KEYS))
    .select(['key', 'value'])
    .execute();
  const stored = new Map(rows.map(({ key, value }) => [key, value]));
  const { review, health, files, emails } = DEFAULT_SETTINGS;
  const read = <K extends Key>(key: K, otherwise: z.output<(typeof KEYS)[K]>) => {
    const { success, data } = KEYS[key].safeParse(stored.get(key));
    return success ? (data as z.output<(typeof KEYS)[K]>) : otherwise;
  };
  return {
    review: {
      targetHours: read('sla.target_hours', review.targetHours),
      warnPercent: read('sla.warn_percent', review.warnPercent),
      pauseWeekends: read('sla.pause_weekends', review.pauseWeekends),
    },
    health: read('health.rules', health),
    files: {
      evidenceMb: read('evidence.max_mb', files.evidenceMb),
      resourceMb: read('resources.max_mb_staff', files.resourceMb),
      studentMb: read('files.max_mb_student', files.studentMb),
      studioMb: read('files.max_mb_studio', files.studioMb),
    },
    emails: read('email.wording', emails),
  };
}
