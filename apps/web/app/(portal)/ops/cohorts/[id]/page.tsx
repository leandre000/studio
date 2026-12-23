import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ReadWorkbook } from './read-workbook.tsx';

export const metadata: Metadata = { title: 'Workbook' };

interface Props {
  params: Promise<{ id: string }>;
}

export default async function Page({ params }: Props) {
  const { id } = await params;
  return (
    <Suspense>
      <ReadWorkbook id={id} />
    </Suspense>
  );
}
