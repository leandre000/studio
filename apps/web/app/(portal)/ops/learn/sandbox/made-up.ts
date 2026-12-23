import type { ReviewAction, RubricRow } from '@studio/shared';
import type { ContextType } from 'react';
import { ApiError } from '../../../../../lib/api.ts';
import type { Evidence } from '../../../../../lib/evidence.ts';
import { hintFor, type Expected } from '../../../../../lib/learning.ts';
import type { QueueItem, Review } from '../../../../../lib/review.ts';
import type { QueueSource } from '../../queue/source.ts';

interface MadeUp extends Expected {
  student: string;
  title: string;
  fileName: string;
  preview: NonNullable<Evidence['preview']>;
  about: string;
  note: string;
  outcome: { code: string; title: string; looksFor: string };
  rubric: RubricRow[];
  minutesLeft: number;
}

const row = (criterion: string, meets: string): RubricRow => ({
  criterion,
  notYet: '',
  meets,
  further: '',
});

const WORK: MadeUp[] = [
  {
    student: 'Amina (sample)',
    title: 'Yield by plot',
    fileName: 'yield-by-plot.csv',
    preview: {
      kind: 'table',
      header: ['plot', 'date', 'yield_kg', 'observer'],
      rows: [
        ['A-01', '2026-03-04', '12.4', 'SA'],
        ['A-02', '2026-03-04', '11.9', 'SA'],
        ['A-03', '2026-03-05', '13.1', 'SA'],
        ['B-01', '2026-03-05', '9.8', 'SA'],
      ],
      rowCount: 24,
      columnCount: 4,
    },
    about: 'The harvest of 24 plots, weighed on two days.',
    note: 'I weighed each plot twice and wrote down the mean.',
    outcome: {
      code: '2.1',
      title: 'Record data so that others can use it',
      looksFor: 'A clean sheet with one row for each plot, and units.',
    },
    rubric: [
      row('Units', 'Each number has a unit in its heading'),
      row('Dates', 'Each row says when it was measured'),
    ],
    minutesLeft: 95,
    needs: 'verify',
    because: 'Every row has a date, a unit and an observer.',
  },
  {
    student: 'Benoit (sample)',
    title: 'Soil samples',
    fileName: 'soil-samples.csv',
    preview: {
      kind: 'table',
      header: ['plot', 'depth', 'ph'],
      rows: [
        ['A-01', '10', '5.6'],
        ['A-02', '10', '56'],
        ['A-03', '', '5.8'],
        ['A-04', '10', '5.5'],
      ],
      rowCount: 18,
      columnCount: 3,
    },
    about: 'Soil acidity in 18 plots.',
    note: '',
    outcome: {
      code: '2.1',
      title: 'Record data so that others can use it',
      looksFor: 'A clean sheet with one row for each plot, and units.',
    },
    rubric: [
      row('Units', 'Each number has a unit in its heading'),
      row('Values', 'Nothing is missing or out of range'),
    ],
    minutesLeft: 260,
    needs: 'request_revision',
    because: 'Plot A-02 has a pH of 56, and one depth is missing.',
  },
  {
    student: 'Chantal (sample)',
    title: 'Plan of the plots',
    fileName: 'plot-plan.txt',
    preview: {
      kind: 'text',
      start:
        'Four rows of six plots, 5 by 5 metres each.\nRows run from east to west. A path of 1 metre lies between the rows.\nNorth is at the top. The scale is 1 to 200.\nPlots were given to a treatment by drawing lots.',
    },
    about: 'How the field is laid out.',
    note: 'Is it clear enough how I chose the plots?',
    outcome: {
      code: '2.2',
      title: 'Lay out a field so that a comparison is fair',
      looksFor: 'Size, scale, direction, and how plots were given to treatments.',
    },
    rubric: [row('Fair comparison', 'Says how plots were given to treatments')],
    minutesLeft: 700,
    needs: 'verify',
    because:
      'It has the size, the scale and the lots. The question deserves an answer in the note.',
  },
  {
    student: 'David (sample)',
    title: 'What the farmers said',
    fileName: 'interviews.txt',
    preview: {
      kind: 'text',
      start:
        'Interview 1. Sample Farmer, phone 0000 000 000, house behind the sample school.\nSays the new variety needs less water, but tastes different.\n\nInterview 2. Prefers the old seeds, because the neighbours do.',
    },
    about: 'Notes from two talks in the field.',
    note: 'I wrote it down the same evening.',
    outcome: {
      code: '2.3',
      title: 'Collect what people say with care',
      looksFor: 'Notes that say what was asked, and protect who said it.',
    },
    rubric: [row('Care for people', 'Nobody can be recognised from the notes')],
    minutesLeft: 1_180,
    needs: 'request_revision',
    because: 'The first interview says who the farmer is and where they live.',
  },
];

const MODULE = { id: 'practice', position: 2, title: 'Practice work' };
const HOUR_MS = 3_600_000;

/** Work for one round of practice. Decisions are kept in this tab until the next round. */
export function practiceSource(): NonNullable<ContextType<typeof QueueSource>> {
  const open = new Map(WORK.map((work, index) => [`practice-${index}`, work]));
  const sentAt = new Date(Date.now() - HOUR_MS).toISOString();

  const itemOf = (id: string, work: MadeUp): QueueItem => ({
    id,
    student: { id, fullName: work.student },
    title: work.title,
    status: 'under_review',
    courseCode: 'RES 202',
    courseTitle: 'Practice course',
    module: MODULE,
    outcomes: [work.outcome],
    versionNo: 1,
    submittedAt: sentAt,
    answeredAt: null,
    standing: work.minutesLeft < 120 ? 'at_risk' : 'on_time',
    minutesLeft: work.minutesLeft,
    assignee: null,
  });

  const reviewOf = (id: string, work: MadeUp): Review => {
    const item = itemOf(id, work);
    const version = {
      versionNo: 1,
      fileName: work.fileName,
      fileType: work.preview.kind === 'table' ? ('csv' as const) : ('txt' as const),
      size: 2_048,
      state: 'ready' as const,
      rejectedReason: null,
      createdAt: sentAt,
    };
    return {
      ...item,
      note: work.note,
      decidedAt: null,
      artifact: {
        id,
        courseCode: item.courseCode,
        title: work.title,
        description: work.about,
        capturedOn: null,
        hasLocation: false,
        status: item.status,
        verifiedVersion: null,
        current: version,
        next: null,
        preview: work.preview,
        pictureUrl: null,
        outcomes: [{ ...work.outcome, id }],
        isOpenToClassmates: false,
        mine: false,
        versions: [version],
      },
      messages: [],
      mayAssign: false,
      criteria: [{ description: work.outcome.looksFor, rubric: work.rubric }],
    };
  };

  const decide = (id: string, action: ReviewAction) => {
    if (action !== 'feedback') open.delete(id);
  };

  return {
    getQueue: (query) => {
      const isMine = new URLSearchParams(query).get('whose') === 'mine';
      const items = isMine ? [] : [...open].map(([id, work]) => itemOf(id, work));
      return Promise.resolve({
        items,
        found: items.length,
        open: { mine: 0, all: open.size },
        weekendsCount: false,
      });
    },
    getReview: (id) => {
      const work = open.get(id);
      return work ? Promise.resolve(reviewOf(id, work)) : Promise.reject(new ApiError());
    },
    decide: ({ id }, action) => {
      decide(id, action);
      return Promise.resolve();
    },
    decideAll: (items, action) => {
      for (const { id } of items) decide(id, action);
      return Promise.resolve({ refused: [] });
    },
    practice: {
      hintFor: ({ title }, action) => {
        const work = WORK.find((one) => one.title === title);
        return work ? hintFor(work, action) : '';
      },
    },
  };
}
