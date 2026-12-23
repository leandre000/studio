import type { Metadata } from 'next';
import { ReviewQueue } from './queue.tsx';

export const metadata: Metadata = { title: 'Queue' };

export default function Page() {
  return <ReviewQueue />;
}
