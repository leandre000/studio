import type { Metadata } from 'next';
import { BadgeCheck } from 'lucide-react';
import { DownloadPdf } from '../../../../components/download-pdf.tsx';
import { Logo } from '../../../../components/logo.tsx';
import { Paper } from '../../../../components/paper.tsx';
import { Scene } from '../../../../components/scene.tsx';
import { countOf } from '../../../../lib/courses.ts';
import { getPublic, part } from '../../../../lib/public-page.ts';
import { monthOf, type PaperView } from '../../../../lib/publishing.ts';
import { PrintButton } from '../../print-button.tsx';

interface Address {
  params: Promise<{ token: string }>;
}
const pathOf = async ({ params }: Address) => `/papers/${part((await params).token)}`;
const load = async (path: string) => (await getPublic(path)) as PaperView;

export async function generateMetadata(address: Address): Promise<Metadata> {
  const { title, author, course } = await load(await pathOf(address));
  const description = `By ${author}. ${course.title}, RCIL Learning Studio.`;
  return { title, description, openGraph: { type: 'article', title, description } };
}

export default async function Page(address: Address) {
  const path = await pathOf(address);
  const paper = await load(path);
  const { publishedAt, course, evidence } = paper;
  return (
    // Always white, like something printed.
    <div data-theme="light" className="min-h-dvh">
      <header className="no-print mx-auto flex max-w-[1072px] items-center justify-between px-5 py-6">
        <Logo />
        <PrintButton />
      </header>
      <div className="no-print bg-sky relative h-[140px] overflow-hidden md:h-[260px]">
        <Scene className="absolute inset-x-0 bottom-0 h-[220px] w-full" />
      </div>
      <main className="mx-auto flex max-w-[1072px] flex-col gap-10 px-5 py-10 lg:flex-row lg:gap-16">
        <div className="min-w-0 flex-1">
          <Paper
            isPage
            paper={paper}
            byline={`, RCIL research trainee.${publishedAt ? ` ${monthOf(publishedAt)}.` : ''}`}
          />
        </div>
        <aside aria-label="About this paper" className="flex shrink-0 flex-col gap-5 lg:w-[288px]">
          <div className="text-ok flex items-center gap-4 rounded-2xl border-2 border-current p-5">
            <BadgeCheck size={36} strokeWidth={1.75} aria-hidden className="shrink-0" />
            <p>
              <strong className="block">Verified by RCIL</strong>
              <span className="s-small block">
                {course.code}, {course.title}. {countOf(evidence.length, 'piece')} of evidence
                checked by staff.
              </span>
            </p>
          </div>
          <div className="no-print">
            <DownloadPdf isMain at={`/public${path}`} />
          </div>
        </aside>
      </main>
    </div>
  );
}
