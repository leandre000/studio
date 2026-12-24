import type { Metadata } from 'next';
import { TrackVersionPage } from './writer.tsx';

export const metadata: Metadata = { title: 'Write lessons' };

interface Props {
  params: Promise<{ id: string }>;
}

export default async function Page({ params }: Props) {
  return <TrackVersionPage id={(await params).id} />;
}
