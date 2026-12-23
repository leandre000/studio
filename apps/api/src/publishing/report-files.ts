import { PdfWriter } from './pdf-writer.ts';

export interface ReportRow {
  cohort: string;
  course: string;
  trainees: number;
  finished: number;
  outcomes: number;
  outcomesVerified: number;
  reviewsAnswered: number;
  evidenceVerified: number;
  verifiedFirstTime: number;
  averageHours: number | null;
  papersPublished: number;
}
interface About {
  title: string;
  cohort: string | null;
  startsOn: string;
  endsOn: string;
}

const COLUMNS = [
  ['cohort', 'Cohort'],
  ['course', 'Course'],
  ['trainees', 'Trainees'],
  ['finished', 'Finished the course'],
  ['outcomes', 'Required outcomes'],
  ['outcomesVerified', 'Required outcomes verified'],
  ['reviewsAnswered', 'Reviews answered in these dates'],
  ['evidenceVerified', 'Evidence verified in these dates'],
  ['verifiedFirstTime', 'Of that, verified the first time'],
  ['averageHours', 'Average hours to the first answer'],
  ['papersPublished', 'Papers published in these dates'],
] as const satisfies [keyof ReportRow, string][];

/** A cell that starts like a formula would run in a spreadsheet, so it gets a quote in front. */
const cellOf = (value: string | number | null): string => {
  const text = String(value ?? '');
  const safe = typeof value === 'string' && /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return /[",\n\r]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
};

/** With a mark at the start that tells spreadsheets how the letters are written. */
export const reportCsv = (rows: ReportRow[]): string =>
  `\ufeff${[
    COLUMNS.map(([, label]) => label),
    ...rows.map((row) => COLUMNS.map(([key]) => row[key])),
  ]
    .map((cells) => cells.map(cellOf).join(','))
    .join('\r\n')}\r\n`;

const day = (date: string): string =>
  new Date(date).toLocaleDateString('en-GB', { timeZone: 'UTC', dateStyle: 'long' });
const share = (part: number, whole: number): string =>
  whole === 0 ? '-' : `${Math.round((part / whole) * 100)}%`;

export async function reportPdf(about: About, rows: ReportRow[]): Promise<Buffer> {
  const pdf = new PdfWriter({ title: about.title, author: 'RCIL' });
  const total = (key: 'evidenceVerified' | 'reviewsAnswered' | 'papersPublished') =>
    rows.reduce((all, row) => all + row[key], 0);
  pdf.heading(1, about.title);
  pdf.paragraph([
    {
      text: `${about.cohort ?? 'All cohorts'}, ${day(about.startsOn)} to ${day(about.endsOn)}`,
      bold: true,
    },
  ]);
  pdf.paragraph([
    {
      text:
        `In these dates, ${total('reviewsAnswered')} reviews were answered, ` +
        `${total('evidenceVerified')} pieces of evidence were verified, and ` +
        `${total('papersPublished')} papers were published.`,
    },
  ]);
  const cells = (texts: (string | number)[]) => texts.map((text) => [{ text: String(text) }]);
  for (const [cohort, some] of Map.groupBy(rows, (row) => row.cohort)) {
    pdf.heading(2, cohort);
    pdf.heading(3, 'Progress on the day this report was made');
    pdf.table([
      cells(['Course', 'Trainees', 'Finished', 'Outcomes verified']),
      ...some.map((row) =>
        cells([
          row.course,
          row.trainees,
          `${row.finished} (${share(row.finished, row.trainees)})`,
          `${row.outcomesVerified} of ${row.outcomes} (${share(row.outcomesVerified, row.outcomes)})`,
        ]),
      ),
    ]);
    pdf.heading(3, 'Reviews and papers in these dates');
    pdf.table([
      cells(['Course', 'Verified', 'First time', 'Hours to an answer', 'Papers']),
      ...some.map((row) =>
        cells([
          row.course,
          row.evidenceVerified,
          share(row.verifiedFirstTime, row.evidenceVerified),
          row.averageHours ?? '-',
          row.papersPublished,
        ]),
      ),
    ]);
  }
  if (rows.length === 0) pdf.paragraph([{ text: 'Nobody has joined a course here yet.' }]);
  pdf.heading(2, 'How this was counted');
  pdf.list([
    [{ text: 'An outcome counts once a member of staff has verified evidence for it.' }],
    [{ text: 'A trainee finished a course when all its required outcomes are verified.' }],
    [{ text: '“First time” is the share of verified evidence that nobody had to send again.' }],
    [{ text: 'This report holds totals only. It names no trainee and quotes no draft.' }],
  ]);
  return pdf.end('RCIL Learning Studio');
}
