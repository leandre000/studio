import type { Metadata } from 'next';
import { Workbook } from './workbook.tsx';

export const metadata: Metadata = { title: 'Write' };

interface Props {
  params: Promise<{ id: string }>;
}

export default async function Page({ params }: Props) {
  return <Workbook id={(await params).id} />;
}
