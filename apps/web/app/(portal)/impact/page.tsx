import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { EmptySection } from '../../../components/empty-section.tsx';
import { findSection } from '../../../lib/portals.ts';

const section = findSection('/impact');

export const metadata: Metadata = { title: section?.label ?? 'Not found' };

export default function Page() {
  if (!section) notFound();
  return <EmptySection section={section} />;
}
