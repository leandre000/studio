import type { Metadata } from 'next';
import { TrackPage } from './track.tsx';

export const metadata: Metadata = { title: 'Lessons for staff' };

interface Props {
  params: Promise<{ id: string }>;
}

export default async function Page({ params }: Props) {
  return <TrackPage id={(await params).id} />;
}
