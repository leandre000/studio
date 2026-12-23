import type { Metadata } from 'next';
import { Classroom } from '../../../../studio/live/[id]/classroom.tsx';

export const metadata: Metadata = { title: 'Live training' };

interface Props {
  params: Promise<{ id: string }>;
}

export default async function Page({ params }: Props) {
  return <Classroom id={(await params).id} home="/ops/learn" />;
}
