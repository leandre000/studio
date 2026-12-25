/** What administrators can change without a developer (FR-ADM-006). */

/** Emails whose wording can be changed. Greeting, button and link stay as they are. */
export const EDITABLE_EMAILS = [
  'invitation',
  'password_reset',
  'new_feedback',
  'revision_requested',
  'evidence_verified',
] as const;
export type EditableEmail = (typeof EDITABLE_EMAILS)[number];

export interface EmailWording {
  subject: string;
  /** An empty line starts a new paragraph. `{title}` is the name of the piece of work. */
  text: string;
}

/** The two steps from "On Track": days that lead to a talk, and days that mean "At Risk". */
export interface Steps {
  talk: number;
  atRisk: number;
}

export interface StudioSettings {
  review: {
    /** Hours until the first answer (FR-REV-006). */
    targetHours: number;
    /** After how much of that time staff are warned, in percent (FR-REV-007). */
    warnPercent: number;
    pauseWeekends: boolean;
  };
  health: {
    /** Days without writing or evidence. */
    quietDays: Steps;
    /** Days since the deadline of a module that still has something to send. */
    lateDays: Steps;
    /** When an open request for a change counts as old. */
    oldRequestDays: number;
    /** How many of those there are. */
    oldRequests: Steps;
  };
  files: {
    /** The largest single file. */
    evidenceMb: number;
    resourceMb: number;
    /** All files of one student together. */
    studentMb: number;
    /** All files of everybody together, below what the storage plan holds. */
    studioMb: number;
  };
  emails: Partial<Record<EditableEmail, EmailWording>>;
}

/** Provisional, awaiting the course leads (OI-02, FR-REV-006, FR-REV-007). */
export const DEFAULT_SETTINGS: StudioSettings = {
  review: { targetHours: 24, warnPercent: 80, pauseWeekends: false },
  health: {
    quietDays: { talk: 7, atRisk: 14 },
    lateDays: { talk: 7, atRisk: 14 },
    oldRequestDays: 7,
    oldRequests: { talk: 1, atRisk: 2 },
  },
  // The free plan holds 5 GB, and the backups of production are in it too (docs/vendor-limits.md).
  files: { evidenceMb: 25, resourceMb: 50, studentMb: 100, studioMb: 4000 },
  emails: {},
};
