import type { Metadata } from 'next';
import { StudentPage } from './student.tsx';

export const metadata: Metadata = { title: 'Student' };

interface Props {
  params: Promise<{ id: string }>;
}

export default async function Page({ params }: Props) {
  const { id } = await params;
  return <StudentPage id={id} />;
}
