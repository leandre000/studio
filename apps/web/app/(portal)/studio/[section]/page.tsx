import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { EmptySection } from '../../../../components/empty-section.tsx';
import { findSection } from '../../../../lib/portals.ts';

interface Props {
  params: Promise<{ section: string }>;
}

const sectionOf = async ({ params }: Props) => findSection(`/studio/${(await params).section}`);

export async function generateMetadata(props: Props): Promise<Metadata> {
  return { title: (await sectionOf(props))?.label ?? 'Not found' };
}

export default async function Page(props: Props) {
  const section = await sectionOf(props);
  if (!section) notFound();
  return <EmptySection section={section} />;
}
