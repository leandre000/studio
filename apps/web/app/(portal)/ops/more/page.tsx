import type { Metadata } from 'next';
import { More } from './more.tsx';

export const metadata: Metadata = { title: 'More' };

export default function Page() {
  return <More />;
}
