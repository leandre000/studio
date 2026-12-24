import type { TrackContent } from '@studio/shared';
import { PdfWriter } from '../publishing/pdf-writer.ts';

/** Says what somebody finished, and nothing about how: no answers, no marks, no time spent. */
export async function certificatePdf({
  name,
  content: { title, lessons, skills },
  finishedAt,
}: {
  name: string;
  content: TrackContent;
  finishedAt: Date;
}): Promise<Buffer> {
  const day = finishedAt.toLocaleDateString('en-GB', {
    timeZone: 'Africa/Kigali',
    dateStyle: 'long',
  });
  const pdf = new PdfWriter({ title: `Certificate: ${title}`, author: 'RCIL' });
  pdf.logo();
  pdf.paragraph([{ text: 'Certificate of completion', bold: true }]);
  pdf.heading(1, title);
  pdf.paragraph([
    { text: name, bold: true },
    { text: ` finished every lesson of this training for RCIL staff on ${day}.` },
  ]);
  pdf.heading(2, 'Lessons');
  pdf.list(
    lessons.map((lesson) => [{ text: lesson.title }]),
    { ordered: true },
  );
  if (skills.length > 0) {
    pdf.heading(2, 'Skills');
    pdf.paragraph([{ text: skills.join(', ') }]);
  }
  pdf.paragraph(
    [{ text: 'This is a record of training inside RCIL. It is not an accredited qualification.' }],
    { small: true },
  );
  return pdf.end('RCIL Learning Studio');
}
