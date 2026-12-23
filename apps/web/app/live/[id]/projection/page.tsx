import type { Metadata } from 'next';
import { ClassScreen } from './class-screen.tsx';

export const metadata: Metadata = { title: 'Class screen' };

interface Props {
  params: Promise<{ id: string }>;
}

export default async function Page({ params }: Props) {
  return <ClassScreen id={(await params).id} />;
}
