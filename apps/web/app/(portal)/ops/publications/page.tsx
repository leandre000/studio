import type { Metadata } from 'next';
import { Suspense } from 'react';
import { Publications } from './publications.tsx';

export const metadata: Metadata = { title: 'Publications' };

export default function Page() {
  return (
    <Suspense>
      <Publications />
    </Suspense>
  );
}
