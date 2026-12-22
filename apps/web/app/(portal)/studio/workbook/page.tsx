import type { Metadata } from 'next';
import { Workbooks } from './workbooks.tsx';

export const metadata: Metadata = { title: 'Write' };

export default function Page() {
  return <Workbooks />;
}
