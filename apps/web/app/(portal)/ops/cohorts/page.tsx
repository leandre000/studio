import type { Metadata } from 'next';
import { Students } from './students.tsx';

export const metadata: Metadata = { title: 'Students' };

export default function Page() {
  return <Students />;
}
