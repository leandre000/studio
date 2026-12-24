import type { Metadata } from 'next';
import { Tracks } from './tracks.tsx';

export const metadata: Metadata = { title: 'Write lessons' };

export default function Page() {
  return <Tracks />;
}
