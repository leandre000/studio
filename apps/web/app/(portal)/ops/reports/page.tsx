import type { Metadata } from 'next';
import { Reports } from './reports.tsx';

export const metadata: Metadata = { title: 'Reports' };

export default function Page() {
  return <Reports />;
}
