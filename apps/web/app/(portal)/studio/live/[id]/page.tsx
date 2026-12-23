import type { Metadata } from 'next';
import { Classroom } from './classroom.tsx';

export const metadata: Metadata = { title: 'Live session' };

interface Props {
  params: Promise<{ id: string }>;
}

export default async function Page({ params }: Props) {
  return <Classroom id={(await params).id} home="/studio/live" />;
}
