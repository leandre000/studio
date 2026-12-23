/** One thing that reviewers look for in an outcome, and what three kinds of work look like. */
export interface RubricRow {
  criterion: string;
  notYet: string;
  meets: string;
  further: string;
}

export const MAX_MODULES = 20;
/** So that the codes, such as 2.9, also sort as text. */
export const MAX_OUTCOMES = 9;
export const MAX_RUBRIC_ROWS = 12;
