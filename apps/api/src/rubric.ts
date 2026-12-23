import { MAX_RUBRIC_ROWS } from '@studio/shared';
import { z } from 'zod';

const cell = z.string().trim().max(500);

const rubricRow = z.strictObject({
  criterion: cell,
  notYet: cell,
  meets: cell,
  further: cell,
});
export const rubricRows = z.array(rubricRow).max(MAX_RUBRIC_ROWS);

/** `outcomes.rubric`. Outcomes from before the course builder have an empty object. */
const stored = z.object({ rows: rubricRows.default([]) });
export const rubricFrom = (value: unknown): z.infer<typeof rubricRows> => stored.parse(value).rows;
